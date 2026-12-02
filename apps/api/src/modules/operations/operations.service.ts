import { Injectable, BadRequestException, ForbiddenException, NotFoundException, ConflictException } from '@nestjs/common';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { parseRecord } from '../workspace/records';
import { AdmissionAccountsService, AdmissionPortalAccess } from './admission-accounts.service';

const managers=['SUPER_ADMIN','SCHOOL_OWNER','PRINCIPAL','DEPUTY_PRINCIPAL','SCHOOL_ADMIN'];
const teachers=['TEACHER','CLASS_TEACHER','EXAM_OFFICER'];
const stages=['INQUIRY_RECEIVED','INTERVIEW_SCHEDULED','ACCEPTED','FEE_PAID','ADMITTED'];
export interface Actor {userId:string;role:string;firstName?:string;lastName?:string}
@Injectable()
export class OperationsService {
 constructor(private db:PrismaService,private tenants:TenantService,private accounts:AdmissionAccountsService){}
 tenant(){return this.tenants.requireTenantContext();}
 private allow(user:Actor,roles:string[]){if(!roles.includes(user.role))throw new ForbiddenException('This action is not available to your role');}
 private parse(fields:Record<string,string>,input:Record<string,unknown>){const data=parseRecord({model:'operation',fields},input);for(const [key,value] of Object.entries(data))if(value instanceof Date&&typeof input[key]==='string'&&String(input[key]).length===10&&value.toISOString().slice(0,10)!==input[key])throw new BadRequestException('Choose a valid '+key);return data;}
 private async audit(user:Actor,action:string,id:string,tx:any=this.db){await tx.auditLog.create({data:{tenantId:this.tenant(),userId:user.userId,action,entityType:'schoolOperation',entityId:id}});}
 private async assignedClassIds(user:Actor){
  const tenantId=this.tenant();
  const staff=await this.db.staff.findFirst({where:{tenantId,userId:user.userId,status:'ACTIVE'}});
  if(!staff)return [];
  const [lessons,assignments]=await Promise.all([
   this.db.timetableEntry.findMany({where:{tenantId,teacherId:staff.id},select:{classId:true}}),
   this.db.preschoolStaffAssignment.findMany({where:{tenantId,staffId:staff.id},select:{classId:true}}),
  ]);
  return [...new Set([...lessons,...assignments].map(row=>row.classId))];
 }
 async classAccess(user:Actor,classId:string){this.allow(user,[...managers,...teachers]);if(!await this.db.class.findFirst({where:{id:classId,tenantId:this.tenant()}}))throw new NotFoundException('Class not found');if(teachers.includes(user.role)&&!(await this.assignedClassIds(user)).includes(classId))throw new ForbiddenException('Class is not assigned to you');}
 async studentAccess(user:Actor,id:string){const student=await this.db.student.findFirst({where:{id,tenantId:this.tenant(),deletedAt:null},include:{currentClass:true,guardianLinks:{include:{guardian:true}}}});if(!student)throw new NotFoundException('Student not found');if(user.role==='STUDENT'){if(student.userId!==user.userId)throw new ForbiddenException('Student access denied');}else if(user.role==='PARENT'){if(!student.guardianLinks.some(link=>link.guardian.userId===user.userId))throw new ForbiddenException('Family access denied');}else if(teachers.includes(user.role))await this.classAccess(user,student.currentClassId||'');else this.allow(user,[...managers,'TRANSPORT_OFFICER','RECEPTIONIST','ACCOUNTANT']);return student;}
 async options(user:Actor){
  const tenantId=this.tenant();let where:any={tenantId,deletedAt:null};let classWhere:any={tenantId};
  if(user.role==='PARENT')where.guardianLinks={some:{guardian:{userId:user.userId,tenantId}}};
  else if(user.role==='STUDENT')where.userId=user.userId;
  else if(teachers.includes(user.role)){classWhere.id={in:await this.assignedClassIds(user)};where.currentClassId=classWhere.id;}
  else this.allow(user,[...managers,'TRANSPORT_OFFICER','RECEPTIONIST','ACCOUNTANT']);
  const staffView=managers.includes(user.role)||teachers.includes(user.role);const transportView=managers.includes(user.role)||user.role==='TRANSPORT_OFFICER';
  const [students,classes,staff,subjects,schools,routes,entries]=await Promise.all([
   this.db.student.findMany({where,select:{id:true,firstName:true,lastName:true,currentClassId:true},orderBy:{firstName:'asc'}}),
   staffView?this.db.class.findMany({where:classWhere,select:{id:true,name:true}}):[],
   staffView||transportView?this.db.staff.findMany({where:{tenantId,status:'ACTIVE'},select:{id:true,firstName:true,lastName:true,isTeacher:true,userId:true}}):[],
   staffView?this.db.subject.findMany({where:{tenantId},select:{id:true,name:true}}):[],
   managers.includes(user.role)||user.role==='RECEPTIONIST'?this.db.school.findMany({where:{tenantId},select:{id:true,name:true}}):[],
   transportView?this.db.route.findMany({where:{tenantId},include:{stops:true,vehicle:true}}):[],
   staffView?this.db.timetableEntry.findMany({where:{tenantId,...(classWhere.id?{classId:classWhere.id}:{})},include:{class:true,subject:true,teacher:true},orderBy:[{dayOfWeek:'asc'},{startTime:'asc'}]}):[],
  ]);
  return {students:students.map(s=>({...s,name:s.firstName+' '+s.lastName})),classes,staff:staff.map(s=>({...s,name:s.firstName+' '+s.lastName})),subjects,schools,routes,entries:entries.map(e=>({...e,name:e.class.name+' · '+e.subject.name+' · '+e.dayOfWeek+' / '+e.startTime}))};
 }
 async list(user:Actor,resource:string){
  const tenantId=this.tenant();
  if(resource==='admissions'){this.allow(user,[...managers,'RECEPTIONIST','ACCOUNTANT']);return this.db.admissionRecord.findMany({where:{tenantId},orderBy:{createdAt:'desc'},take:1000,select:{id:true,applicationNumber:true,firstName:true,lastName:true,grade:true,guardianName:true,guardianEmail:true,guardianPhone:true,stage:true,createdAt:true,interview:true,studentId:true,portalAccess:true}});}
  if(resource==='absences'||resource==='portfolio'||resource==='certificates'){
   const options=await this.options(user);const studentIds=options.students.map(s=>s.id);const where={tenantId,studentId:{in:studentIds}};
   if(resource==='absences')return this.db.absenceRequest.findMany({where,include:{student:{select:{firstName:true,lastName:true}}},orderBy:{createdAt:'desc'}}).then(rows=>rows.map(r=>({...r,studentName:r.student.firstName+' '+r.student.lastName})));
   if(resource==='portfolio')return this.db.portfolioEntry.findMany({where,include:{student:{select:{firstName:true,lastName:true}}},orderBy:{achievedOn:'desc'}}).then(rows=>rows.map(r=>({...r,studentName:r.student.firstName+' '+r.student.lastName})));
   return this.db.issuedCertificate.findMany({where,orderBy:{issuedAt:'desc'},select:{id:true,studentId:true,type:true,referenceNumber:true,issuedAt:true,revokedAt:true,snapshot:true}});
  }
  if(resource==='substitutions'){this.allow(user,[...managers,...teachers]);const staff=teachers.includes(user.role)?await this.db.staff.findFirst({where:{tenantId,userId:user.userId}}):null;const rows=await this.db.substitutionDuty.findMany({where:{tenantId,...(staff?{teacherId:staff.id}:teachers.includes(user.role)?{teacherId:'none'}:{})},orderBy:{date:'desc'}});const options=await this.options(user);return rows.map(row=>({...row,lesson:options.entries.find(entry=>entry.id===row.timetableEntryId)?.name||'Assigned lesson',teacherName:options.staff.find(s=>s.id===row.teacherId)?.name||'School teacher'}));}
  if(resource==='travel-assignments'){this.allow(user,[...managers,'TRANSPORT_OFFICER']);return this.db.travelAssignment.findMany({where:{tenantId},include:{route:true,stop:true,student:{select:{firstName:true,lastName:true}}}}).then(rows=>rows.map(r=>({...r,studentName:r.student.firstName+' '+r.student.lastName,routeName:r.route.name,stopName:r.stop.name})));}
  if(resource==='quizzes')return this.quizzes(user);
  throw new NotFoundException('Unknown school service');
 }
 async create(user:Actor,resource:string,input:Record<string,unknown>){
  const tenantId=this.tenant();
  if(resource==='admissions'){this.allow(user,[...managers,'RECEPTIONIST']);return this.newAdmission(input,user.userId);}
  if(resource==='absences'){
   this.allow(user,['PARENT',...managers]);const data=this.parse({studentId:'ref:student!',startDate:'date!',endDate:'date!',reason:'long!'},input);await this.studentAccess(user,data.studentId);
   if(data.endDate<data.startDate)throw new BadRequestException('Absence end date must not precede its start date');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(String(input.startDate))||!/^\d{4}-\d{2}-\d{2}$/.test(String(input.endDate)))throw new BadRequestException('Use calendar dates for absence requests');
   if((data.endDate.getTime()-data.startDate.getTime())/86400000>30)throw new BadRequestException('Absence requests can cover up to 31 days');
   const row=await this.db.absenceRequest.create({data:{tenantId,...data,requestedBy:user.userId} as any});await this.audit(user,'ABSENCE_REQUESTED',row.id);return row;
  }
  if(resource==='portfolio'){this.allow(user,[...managers,...teachers]);const data=this.parse({studentId:'ref:student!',title:'text!',category:'enum:ACADEMIC,SPORTS,ARTS,LEADERSHIP,SERVICE,OTHER!',description:'long',achievedOn:'date!',evidenceUrl:'url'},input);await this.studentAccess(user,data.studentId);const row=await this.db.portfolioEntry.create({data:{tenantId,...data,createdBy:user.userId} as any});await this.audit(user,'ACHIEVEMENT_RECORDED',row.id);return row;}
  if(resource==='substitutions')return this.assignSubstitute(user,input);
  if(resource==='travel-assignments'){this.allow(user,[...managers,'TRANSPORT_OFFICER']);const data=this.parse({studentId:'ref:student!',routeId:'ref:route!',stopId:'ref:stop!'},input);await this.studentAccess(user,data.studentId);const route=await this.db.route.findFirst({where:{id:data.routeId,tenantId},include:{vehicle:true}});if(!route||!route.vehicle||route.vehicle.status!=='ACTIVE')throw new BadRequestException('Choose a route with an active vehicle');if(!await this.db.routeStop.findFirst({where:{id:data.stopId,routeId:data.routeId}}))throw new BadRequestException('Stop is not part of this route');return this.db.$transaction(async tx=>{await tx.route.update({where:{id:route.id,tenantId},data:{updatedAt:new Date()}});const count=await tx.travelAssignment.count({where:{tenantId,routeId:route.id,studentId:{not:data.studentId}}});if(count>=route.vehicle!.capacity)throw new ConflictException('Vehicle capacity has been reached');return tx.travelAssignment.upsert({where:{tenantId_studentId:{tenantId,studentId:data.studentId}},create:{tenantId,...data} as any,update:data});});}
  if(resource==='quizzes')return this.newQuiz(user,input);
  if(resource==='certificates')return this.issueCertificate(user,input);
  throw new NotFoundException('Unknown school service');
 }
 async action(user:Actor,resource:string,id:string,action:string,input:Record<string,unknown>){
  if(resource==='admissions')return this.admissionAction(user,id,action,input);
  if(resource==='absences'&&['approve','reject'].includes(action)){
   this.allow(user,[...managers,...teachers]);const row=await this.db.absenceRequest.findFirst({where:{id,tenantId:this.tenant()}});if(!row)throw new NotFoundException('Absence request not found');await this.studentAccess(user,row.studentId);const data=this.parse({reviewNotes:'long'},input);
   const result=await this.db.absenceRequest.updateMany({where:{id,tenantId:this.tenant(),status:'PENDING'},data:{status:action==='approve'?'APPROVED':'REJECTED',reviewedBy:user.userId,reviewedAt:new Date(),...data}});if(!result.count)throw new ConflictException('This request has already been reviewed');await this.audit(user,'ABSENCE_'+action.toUpperCase(),id);return {id};
  }
  if(resource==='certificates'&&action==='revoke'){this.allow(user,managers);const data=this.parse({reason:'long!'},input);const result=await this.db.issuedCertificate.updateMany({where:{id,tenantId:this.tenant(),revokedAt:null},data:{revokedAt:new Date(),revocationReason:data.reason}});if(!result.count)throw new NotFoundException('Active certificate not found');await this.audit(user,'CERTIFICATE_REVOKED',id);return {id};}
  if(resource==='quizzes'&&action==='publish'){this.allow(user,[...managers,...teachers]);const quiz=await this.quiz(user,id);await this.classAccess(user,quiz.classId);if(quiz.closesAt<=new Date())throw new BadRequestException('Quiz closing time has passed');await this.db.quizDefinition.update({where:{id,tenantId:this.tenant()},data:{status:'PUBLISHED'}});return {id};}
  if(resource==='quizzes'&&action==='start')return this.startQuiz(user,id);
  if(resource==='quiz-attempts'&&action==='submit')return this.submitQuiz(user,id,input);
  throw new NotFoundException('Unknown action');
 }
 private async newAdmission(input:Record<string,unknown>,createdBy?:string){const data=this.parse({schoolId:'ref:school!',firstName:'text!',lastName:'text!',dateOfBirth:'date!',gender:'enum:MALE,FEMALE,OTHER!',grade:'text!',guardianName:'text!',guardianEmail:'email!',guardianPhone:'text!',address:'long',notes:'long'},input);if(data.dateOfBirth>new Date())throw new BadRequestException('Date of birth must be in the past');if(!await this.db.school.findFirst({where:{id:data.schoolId,tenantId:this.tenant()}}))throw new NotFoundException('School not found');const token=randomBytes(32).toString('hex');const row=await this.db.admissionRecord.create({data:{tenantId:this.tenant(),...data,createdBy,applicationNumber:'APP-'+new Date().getFullYear()+'-'+randomBytes(6).toString('hex').toUpperCase(),trackingHash:createHash('sha256').update(token).digest('hex')} as any});return {id:row.id,applicationNumber:row.applicationNumber,trackingToken:token};}
 private async admissionAction(user:Actor,id:string,action:string,input:Record<string,unknown>){
  this.allow(user,[...managers,'RECEPTIONIST']);const tenantId=this.tenant();let portalAccess:AdmissionPortalAccess|undefined;
  if(action==='admit'||action==='resend-invites')this.allow(user,managers);
  const passwords=action==='admit'?await this.accounts.preparePasswords():undefined;
  await this.db.$transaction(async tx=>{
   if(action==='admit')await tx.tenant.update({where:{id:tenantId},data:{updatedAt:new Date()}});
   if(!await tx.admissionRecord.findFirst({where:{id,tenantId}}))throw new NotFoundException('Application not found');await tx.admissionRecord.update({where:{id,tenantId},data:{version:{increment:1}}});const row=(await tx.admissionRecord.findFirst({where:{id,tenantId}}))!;
   if(action==='resend-invites'){
    this.allow(user,managers);this.parse({},input);
    if(row.stage!=='ADMITTED'||!row.portalAccess)throw new BadRequestException('Complete admission before sending portal invitations');
    const access=row.portalAccess as unknown as AdmissionPortalAccess;
    if(Date.now()-Date.parse(access.attemptedAt)<60000)throw new ConflictException('Please wait one minute before resending invitations');
    portalAccess={...access,attemptedAt:new Date().toISOString(),parent:{...access.parent,status:'PENDING'},student:{...access.student,status:'PENDING'}};
    await tx.admissionRecord.update({where:{id,tenantId},data:{portalAccess:portalAccess as any}});
    await this.audit(user,'ADMISSION_INVITES_RESENT',id,tx);return;
   }
   if(row.stage==='ADMITTED')throw new ConflictException('Admission is already complete');
   if(action==='interview'){const data=this.parse({date:'date!',time:'time!',venue:'text!',notes:'long'},input);if(!['INQUIRY_RECEIVED','INTERVIEW_SCHEDULED'].includes(row.stage))throw new BadRequestException('Application has advanced past interview scheduling');await tx.admissionRecord.update({where:{id,tenantId},data:{interview:{...data,date:data.date.toISOString().slice(0,10)},stage:'INTERVIEW_SCHEDULED'}});}
   else if(action==='accept'){if(!['INQUIRY_RECEIVED','INTERVIEW_SCHEDULED'].includes(row.stage))throw new BadRequestException('Application has already advanced');this.parse({},input);await tx.admissionRecord.update({where:{id,tenantId},data:{stage:'ACCEPTED'}});}
   else if(action==='payment'){this.allow(user,managers);if(row.stage!=='ACCEPTED')throw new BadRequestException('Accept the application before recording a payment');const data=this.parse({amount:'int:1:100000000!',method:'enum:CASH,BANK_TRANSFER,UPI,RAZORPAY!',reference:'text!'},input);await tx.admissionRecord.update({where:{id,tenantId},data:{stage:'FEE_PAID',payment:{...data,currency:'INR',recordedAt:new Date().toISOString(),recordedBy:user.userId}}});}
   else if(action==='admit'){
    this.allow(user,managers);if(!['ACCEPTED','FEE_PAID'].includes(row.stage))throw new BadRequestException('Accept the application before enrolling');const data=this.parse({classId:'ref:class!',admissionNumber:'text!',studentEmail:'email'},input);const cls=await tx.class.findFirst({where:{id:data.classId,tenantId,schoolId:row.schoolId}});if(!cls)throw new BadRequestException('Choose a class in the application school');
    const student=await tx.student.create({data:{tenantId,firstName:row.firstName,lastName:row.lastName,dateOfBirth:row.dateOfBirth,gender:row.gender,currentClassId:cls.id,admissionNumber:data.admissionNumber,admissionDate:new Date(),address:row.address}});
    const currentYear=await tx.academicYear.findFirst({where:{tenantId,isCurrent:true}})||await tx.academicYear.findFirst({where:{tenantId},orderBy:{startDate:'desc'}});
    if(currentYear)await tx.enrollment.create({data:{tenantId,studentId:student.id,classId:cls.id,academicYearId:currentYear.id,enrollmentDate:student.admissionDate}});
    portalAccess=await this.accounts.provision(tx,row,student,passwords!,data.studentEmail);
    await tx.admissionRecord.update({where:{id,tenantId},data:{stage:'ADMITTED',studentId:student.id,portalAccess:portalAccess as any}});
   }else throw new NotFoundException('Unknown admission action');await this.audit(user,'ADMISSION_'+action.toUpperCase(),id,tx);return {id};
  });
  return {id,...(portalAccess?{portalAccess:await this.accounts.deliver(id,portalAccess)}:{})};
 }
 async publicSchools(){return this.tenants.run(()=>this.db.school.findMany({where:{tenant:{status:{in:['ACTIVE','TRIAL']}}},select:{id:true,name:true,city:true,state:true,district:true,boardAffiliation:true},orderBy:{name:'asc'},take:100}));}
 async publicApply(input:Record<string,unknown>){return this.tenants.run(async()=>{const school=await this.db.school.findFirst({where:{id:String(input.schoolId),tenant:{status:{in:['ACTIVE','TRIAL']}}}});if(!school)throw new NotFoundException('School not found');this.tenants.setTenantId(school.tenantId);return this.newAdmission(input);});}
 async publicTrack(input:Record<string,unknown>){const data=this.parse({token:'text!'},input);if(!/^[a-f0-9]{64}$/.test(data.token))throw new NotFoundException('Application not found');return this.tenants.run(async()=>{const row=await this.db.admissionRecord.findUnique({where:{trackingHash:createHash('sha256').update(data.token).digest('hex')}});if(!row)throw new NotFoundException('Application not found');return {applicationNumber:row.applicationNumber,stage:row.stage,interview:row.interview?{date:(row.interview as any).date,time:(row.interview as any).time,venue:(row.interview as any).venue}:null,submittedAt:row.createdAt};});}
 private async assignSubstitute(user:Actor,input:Record<string,unknown>){this.allow(user,managers);const tenantId=this.tenant();const data=this.parse({timetableEntryId:'ref:entry!',teacherId:'ref:teacher!',date:'date!',notes:'long'},input);const entry=await this.db.timetableEntry.findFirst({where:{id:data.timetableEntryId,tenantId}});const teacher=await this.db.staff.findFirst({where:{id:data.teacherId,tenantId,isTeacher:true,status:'ACTIVE'}});if(!entry||!teacher)throw new BadRequestException('Choose a saved lesson and active teacher');if((data.date.getUTCDay()||7)!==entry.dayOfWeek)throw new BadRequestException('Date does not match the lesson weekday');return this.db.$transaction(async tx=>{await tx.staff.update({where:{id:teacher.id,tenantId},data:{updatedAt:new Date()}});const busy=await tx.timetableEntry.findFirst({where:{tenantId,teacherId:teacher.id,dayOfWeek:entry.dayOfWeek,id:{not:entry.id},startTime:{lt:entry.endTime},endTime:{gt:entry.startTime}}});const others=await tx.substitutionDuty.findMany({where:{tenantId,teacherId:teacher.id,date:data.date,timetableEntryId:{not:entry.id}}});const ids=others.map(d=>d.timetableEntryId);if(busy||ids.length&&await tx.timetableEntry.findFirst({where:{id:{in:ids},startTime:{lt:entry.endTime},endTime:{gt:entry.startTime}}}))throw new ConflictException('Teacher has an overlapping lesson');const row=await tx.substitutionDuty.upsert({where:{tenantId_timetableEntryId_date:{tenantId,timetableEntryId:entry.id,date:data.date}},create:{tenantId,...data,assignedBy:user.userId} as any,update:{teacherId:teacher.id,notes:data.notes,assignedBy:user.userId}});await this.audit(user,'SUBSTITUTION_ASSIGNED',row.id,tx);return row;});}
 private async quiz(user:Actor,id:string){const row=await this.db.quizDefinition.findFirst({where:{id,tenantId:this.tenant()}});if(!row)throw new NotFoundException('Quiz not found');return row;}
 private async quizzes(user:Actor){const options=await this.options(user);const ids=[...new Set(options.students.map(s=>s.currentClassId).filter(Boolean))] as string[];const staff=managers.includes(user.role)||teachers.includes(user.role);const rows=await this.db.quizDefinition.findMany({where:{tenantId:this.tenant(),...(staff?{classId:{in:options.classes.map(c=>c.id)}}:{classId:{in:ids},status:'PUBLISHED'})},orderBy:{createdAt:'desc'}});if(staff)return rows.map(({questions,...row})=>({...row,questionCount:(questions as any[]).length}));const student=user.role==='STUDENT'?options.students[0]:null;const attempts=student?await this.db.quizAttempt.findMany({where:{tenantId:this.tenant(),studentId:student.id}}):[];return rows.map(({questions,...row})=>({...row,questionCount:(questions as any[]).length,attempt:attempts.find(a=>a.quizId===row.id)||null}));}
 private async newQuiz(user:Actor,input:Record<string,unknown>){this.allow(user,[...managers,...teachers]);const {questions,...fields}=input;const data=this.parse({classId:'ref:class!',subjectId:'ref:subject!',title:'text!',instructions:'long',durationMinutes:'int:1:180!',closesAt:'date!'},fields);await this.classAccess(user,data.classId);if(!await this.db.subject.findFirst({where:{id:data.subjectId,tenantId:this.tenant()}}))throw new BadRequestException('Subject not found');if(data.closesAt<=new Date())throw new BadRequestException('Choose a future closing time');if(!Array.isArray(questions)||questions.length<1||questions.length>50)throw new BadRequestException('Add between 1 and 50 questions');const clean=questions.map((q:any)=>{if(!q||Object.keys(q).some(k=>!['prompt','choices','answer','marks'].includes(k))||typeof q.prompt!=='string'||!q.prompt.trim()||q.prompt.length>2000||!Array.isArray(q.choices)||q.choices.length<2||q.choices.length>6||q.choices.some((c:any)=>typeof c!=='string'||!c.trim()||c.length>500)||!Number.isInteger(q.answer)||q.answer<0||q.answer>=q.choices.length||!Number.isSafeInteger(q.marks)||q.marks<1||q.marks>100)throw new BadRequestException('Invalid quiz question');return {id:randomUUID(),prompt:q.prompt.trim(),choices:q.choices.map((c:string)=>c.trim()),answer:q.answer,marks:q.marks};});const row=await this.db.quizDefinition.create({data:{tenantId:this.tenant(),...data,questions:clean,createdBy:user.userId} as any});await this.audit(user,'QUIZ_CREATED',row.id);return {id:row.id};}
 private async startQuiz(user:Actor,id:string){this.allow(user,['STUDENT']);const quiz=await this.quiz(user,id);const student=await this.db.student.findFirst({where:{tenantId:this.tenant(),userId:user.userId,deletedAt:null}});if(!student||student.currentClassId!==quiz.classId||quiz.status!=='PUBLISHED')throw new ForbiddenException('Quiz is not assigned to you');if(quiz.closesAt<=new Date())throw new BadRequestException('Quiz is closed');const questions=quiz.questions as any[];const expiresAt=new Date(Math.min(quiz.closesAt.getTime(),Date.now()+quiz.durationMinutes*60000));const attempt=await this.db.quizAttempt.upsert({where:{quizId_studentId:{quizId:id,studentId:student.id}},create:{tenantId:this.tenant(),quizId:id,studentId:student.id,expiresAt,maximum:questions.reduce((sum,q)=>sum+q.marks,0)},update:{}});return {id:attempt.id,submittedAt:attempt.submittedAt,score:attempt.score,maximum:attempt.maximum,expiresAt:attempt.expiresAt,serverTime:new Date(),questions:questions.map(({answer,...q})=>q)};}
 private async submitQuiz(user:Actor,id:string,input:Record<string,unknown>){this.allow(user,['STUDENT']);if(Object.keys(input).some(k=>k!=='answers')||!Array.isArray(input.answers))throw new BadRequestException('Submit quiz answers only');const row=await this.db.quizAttempt.findFirst({where:{id,tenantId:this.tenant(),student:{userId:user.userId}},include:{quiz:true}});if(!row)throw new NotFoundException('Attempt not found');if(row.submittedAt)throw new ConflictException('Quiz has already been submitted');const questions=row.quiz.questions as any[];const answers=input.answers as any[];if(answers.length!==questions.length||answers.some((answer,i)=>answer!==null&&(!Number.isInteger(answer)||answer<0||answer>=questions[i].choices.length)))throw new BadRequestException('Invalid quiz answers');const expired=row.expiresAt<new Date();const score=expired?0:questions.reduce((sum,q,i)=>sum+(answers[i]===q.answer?q.marks:0),0);const result=await this.db.quizAttempt.updateMany({where:{id,tenantId:this.tenant(),submittedAt:null},data:{submittedAt:new Date(),answers,score}});if(!result.count)throw new ConflictException('Quiz has already been submitted');return {score,maximum:row.maximum,expired};}
 async getCertificateClearance(user:Actor,studentId:string){
  this.allow(user,managers);
  const tenantId=this.tenant();
  const student=await this.studentAccess(user,studentId);
  const [invoices,activeLoans]=await Promise.all([
   this.db.invoice.findMany({where:{tenantId,studentId:student.id,balanceAmount:{gt:0},status:{in:['PENDING','PARTIALLY_PAID','OVERDUE']}},select:{id:true,invoiceNumber:true,balanceAmount:true}}),
   this.db.bookBorrowing.count({where:{tenantId,borrowerType:'STUDENT',borrowerId:student.id,status:{in:['BORROWED','OVERDUE']}}}),
  ]);
  const outstandingBalance=invoices.reduce((sum,inv)=>sum+inv.balanceAmount,0);
  return {
   studentId:student.id,
   studentName:student.firstName+' '+student.lastName,
   admissionNumber:student.admissionNumber,
   status:student.status,
   outstandingBalance,
   pendingInvoices:invoices.length,
   activeLoans,
   cleared:student.status!=='TRANSFERRED'&&outstandingBalance===0&&activeLoans===0,
  };
 }
 async issueCertificate(user:Actor,input:Record<string,unknown>){
  this.allow(user,managers);
  const tenantId=this.tenant();
  const {forceClearance,...rest}=input;
  if(forceClearance!==undefined&&typeof forceClearance!=='boolean')throw new BadRequestException('Clearance override must be true or false');
  const data=this.parse({studentId:'ref:student!',type:'enum:BONAFIDE,TRANSFER,CHARACTER,ID_CARD!',remarks:'long!'},rest);
  const student=await this.studentAccess(user,data.studentId);
  const school=await this.db.tenant.findFirst({where:{id:tenantId},select:{name:true}});
  if(!school)throw new NotFoundException('School not found');
  if(data.type==='TRANSFER'){
   if(student.status==='TRANSFERRED')throw new ConflictException('Transfer Certificate has already been issued for this student');
   const [unpaid,activeLoans]=await Promise.all([
    this.db.invoice.aggregate({where:{tenantId,studentId:student.id,balanceAmount:{gt:0},status:{in:['PENDING','PARTIALLY_PAID','OVERDUE']}},_sum:{balanceAmount:true},_count:true}),
    this.db.bookBorrowing.count({where:{tenantId,borrowerType:'STUDENT',borrowerId:student.id,status:{in:['BORROWED','OVERDUE']}}}),
   ]);
   const dueMinor=unpaid._sum.balanceAmount||0;
   const canOverride=Boolean(forceClearance)&&['SUPER_ADMIN','SCHOOL_OWNER','PRINCIPAL'].includes(user.role);
   if((dueMinor>0||activeLoans>0)&&!canOverride){
    const parts:string[]=[];
    if(dueMinor>0)parts.push(`pending fee balance of INR ${(dueMinor/100).toFixed(2)}`);
    if(activeLoans>0)parts.push(`${activeLoans} unreturned library book(s)`);
    throw new ConflictException(`Clear student dues before issuing Transfer Certificate: ${parts.join(' and ')}`);
   }
  }
  const referenceNumber=data.type+'-'+new Date().getFullYear()+'-'+randomBytes(6).toString('hex').toUpperCase();
  const token=randomBytes(32).toString('hex');
  const snapshot={
   studentName:student.firstName+' '+student.lastName,
   admissionNumber:student.admissionNumber,
   className:student.currentClass?.name||null,
   institution:school.name,
   remarks:data.remarks,
   issuedBy:[user.firstName,user.lastName].filter(Boolean).join(' '),
   verificationToken:token,
  };
  return this.db.$transaction(async tx=>{
   if(data.type==='TRANSFER'){
    const changed=await tx.student.updateMany({where:{id:student.id,tenantId,deletedAt:null,status:{not:'TRANSFERRED'}},data:{status:'TRANSFERRED',currentClassId:null,currentStreamId:null}});
    if(changed.count!==1)throw new ConflictException('Transfer Certificate has already been issued for this student');
   }
   const row=await tx.issuedCertificate.create({data:{
    tenantId,studentId:student.id,type:data.type,referenceNumber,
    verificationHash:createHash('sha256').update(token).digest('hex'),snapshot,issuedBy:user.userId,
   }});
   if(data.type==='TRANSFER'){
    await tx.travelAssignment.deleteMany({where:{tenantId,studentId:student.id}});
    await this.audit(user,'STUDENT_TRANSFERRED_OUT',student.id,tx);
   }
   await this.audit(user,'CERTIFICATE_ISSUED',row.id,tx);
   return row;
  });
 }
 async verifyCertificate(token:string){if(!/^[a-f0-9]{64}$/.test(token))return {valid:false};return this.tenants.run(async()=>{const row=await this.db.issuedCertificate.findUnique({where:{verificationHash:createHash('sha256').update(token).digest('hex')}});if(!row)return {valid:false};return {valid:!row.revokedAt,type:row.type,referenceNumber:row.referenceNumber,issuedAt:row.issuedAt,institution:(row.snapshot as any).institution};});}
 async learning(user:Actor,studentId:string){const student=await this.studentAccess(user,studentId);const tenantId=this.tenant();const [assignments,materials]=await Promise.all([this.db.assignment.findMany({where:{tenantId,classId:student.currentClassId||'none'},include:{subject:true,submissions:{where:{tenantId,studentId}}},orderBy:{dueDate:'asc'}}),this.db.learningMaterial.findMany({where:{tenantId,OR:[{classId:null},{classId:student.currentClassId||'none'}]},orderBy:{createdAt:'desc'}})]);return {assignments:assignments.map(a=>({id:a.id,title:a.title,description:a.description,subject:a.subject.name,dueDate:a.dueDate,maxMarks:a.maxMarks,submission:a.submissions[0]?{status:a.submissions[0].status,score:a.submissions[0].score,feedback:a.submissions[0].feedback}:null})),materials};}
}
