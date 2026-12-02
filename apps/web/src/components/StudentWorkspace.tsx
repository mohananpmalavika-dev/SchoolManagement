'use client';
import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react';
import { BookOpen, Send, ExternalLink, Printer, X, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { dateLabel, messageFor } from '@/lib/workspace';
import { PageHeading, Panel, EmptyState, StatusPill } from './WorkspaceUI';
import { Button } from './ui';
import { StudentHome } from './StudentHome';
import { SubmissionFiles, type SubmissionFile } from './SubmissionFiles';
export function StudentWorkspace({view='dashboard'}:{view?:string}) {
  const [profile,setProfile]=useState<any>(null);
  const [data,setData]=useState<any>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [assignment,setAssignment]=useState<any>(null);
  const [text,setText]=useState('');
  const [files,setFiles]=useState<File[]>([]);
  const [retained,setRetained]=useState<SubmissionFile[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const [p,d]=await Promise.all([apiClient.get('/students/me'),apiClient.get('/students/me/'+(view==='profile'?'dashboard':view))]);
      setProfile(p.data);setData(d.data);
    } catch(err) {setError(messageFor(err));} finally {setLoading(false);}
  },[view]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{if(assignment)dialog.current?.showModal();else dialog.current?.close();},[assignment]);
  function edit(item:any) { setAssignment(item);setText(item.submission?.text||'');setRetained(item.submission?.attachments||[]);setFiles([]);setError(''); }
  function chooseFiles(chosen:File[]) {
    if(retained.length+files.length+chosen.length>5){setError('Attach up to 5 files.');return;}
    if(chosen.some(file=>!['image/jpeg','image/png','application/pdf'].includes(file.type)||!file.size||file.size>5*1024*1024)){setError('Choose JPG, PNG or PDF files up to 5 MB each.');return;}
    setFiles(previous=>[...previous,...chosen]);setError('');
  }
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    try {
      if(files.length||assignment.submission){
        const form=new FormData();form.append('assignmentId',assignment.id);form.append('text',text.trim());form.append('retainAttachmentIds',JSON.stringify(retained.map(file=>file.id)));form.append('expectedUpdatedAt',assignment.submission?.updatedAt||'new');files.forEach(file=>form.append('files',file));
        await apiClient.post('/workspace/assignment-files',form,{headers:{'Content-Type':'multipart/form-data'},timeout:120000});
      }else await apiClient.post('/workspace/submissions',{data:{assignmentId:assignment.id,text:text.trim()}});
      setAssignment(null);setText('');setNotice('Your work has been submitted to your teacher.');await load();
    } catch(err) {setError(messageFor(err));} finally {setBusy(false);}
  }
  const titles:Record<string,string>={dashboard:'Your learning journey',grades:'My progress',attendance:'My attendance',timetable:'My timetable','report-cards':'My report cards',assignments:'Assignments',materials:'Resources & library',profile:'My profile'};
  return <><PageHeading eyebrow="STUDENT WORKSPACE" title={titles[view]||'My learning'} description="Your classes, progress, and next steps, all in one place." actions={<Button size="sm" variant="outline" leftIcon={<RefreshCw size={15}/>} onClick={()=>void load()} disabled={loading}>Refresh</Button>}/>
    {error&&!assignment&&<div className="state-box" role="alert">{error}<button className="underline ml-3" onClick={()=>void load()}>Try again</button></div>}
    {notice&&<div className="state-box success" role="status">{notice}</div>}
    {loading&&!data?<div className="skeleton h-48" aria-busy="true" aria-label="Loading student records"/>:data&&profile&&<>
      {view==='dashboard'&&<StudentHome profile={profile} data={data}/>}
      {view==='attendance'&&<Panel title="Attendance history" subtitle="Your saved daily registers">{data.records.length?<div className="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Remarks</th></tr></thead><tbody>{data.records.map((record:any)=><tr key={record.id}><td>{dateLabel(record.date)}</td><td><StatusPill value={record.status}/></td><td>{record.remarks||'—'}</td></tr>)}</tbody></table></div>:<EmptyState title="Your school days will appear here"/>}</Panel>}
      {view==='timetable'&&<Panel title="Class timetable" subtitle={profile.class?.name}>{data.schedule.length?<div className="table-wrap"><table><thead><tr><th scope="col">Day</th><th scope="col">Time</th><th scope="col">Subject</th><th scope="col">Teacher</th><th scope="col">Room</th></tr></thead><tbody>{data.schedule.map((lesson:any)=><tr key={lesson.id}><td className="capitalize">{lesson.day.toLowerCase()}</td><td>{lesson.startTime}–{lesson.endTime}</td><td>{lesson.subject}</td><td>{lesson.teacher}</td><td>{lesson.room||'—'}</td></tr>)}</tbody></table></div>:<EmptyState title="Your timetable is taking shape" description="Lessons appear when your school saves its timetable."/>}</Panel>}
      {view==='grades'&&<Panel title="Published assessment results" subtitle={data.overallAverage===null?'Awaiting results':'Overall average: '+data.overallAverage+'%'}>{data.recentAssessments.length?<div className="table-wrap"><table><thead><tr><th scope="col">Subject</th><th scope="col">Assessment</th><th scope="col">Marks</th><th scope="col">Grade</th></tr></thead><tbody>{data.recentAssessments.map((result:any)=><tr key={result.id}><td>{result.subject}</td><td>{result.exam}</td><td>{result.score} / {result.total}</td><td><StatusPill value={result.grade}/></td></tr>)}</tbody></table></div>:<EmptyState title="Learning happens one step at a time" description="Published results will appear here."/>}</Panel>}
      {view==='report-cards'&&<Panel title="Published report cards">{data.reportCards.length?<div className="panel-body">{data.reportCards.map((report:any)=><div className="activity-row" key={report.id}><BookOpen size={24}/><div><strong>{report.term.name}</strong><p>{report.classTeacherComments}</p><p>{report.principalComments}</p><time>Grade {report.overallGrade||'—'} · {Math.round(report.averagePercentage)}%</time></div></div>)}<Button size="sm" variant="outline" leftIcon={<Printer size={15}/>} onClick={()=>window.print()}>Print report summary</Button></div>:<EmptyState title="No report cards published yet"/>}</Panel>}
      {view==='assignments'&&<div className="content-stack"><Panel title="Your next steps" subtitle={data.pending.length+' assignments to complete'}>{data.pending.length?<div className="panel-body">{data.pending.map((item:any)=><div className="activity-row assignment-row" key={item.id}><div className="activity-icon"><BookOpen size={20}/></div><div className="flex-1 min-w-0"><strong>{item.title}</strong><p>{item.subject} · Due {dateLabel(item.dueDate)}</p><p className="whitespace-pre-wrap">{item.description}</p></div><Button size="sm" onClick={()=>edit(item)}>Submit work</Button></div>)}</div>:<EmptyState title="You’re caught up" description="Your next assignments will appear here."/>}</Panel><Panel title="Submitted work">{data.completed.length?<div className="panel-body">{data.completed.map((item:any)=><div key={item.id} className="activity-row"><div className="flex-1"><strong>{item.title}</strong><p className="whitespace-pre-wrap">{item.submission.feedback||'Awaiting teacher feedback'}</p>{item.submission.text&&<p className="whitespace-pre-wrap">{item.submission.text}</p>}<SubmissionFiles submissionId={item.submission.id} files={item.submission.attachments}/><time>{item.submission.score!=null?item.submission.score+' / '+item.maxMarks+' marks':'Submitted '+dateLabel(item.submission.submittedAt)}</time></div><StatusPill value={item.status}/>{item.status!=='GRADED'&&<Button size="sm" variant="outline" onClick={()=>edit(item)}>Edit submission</Button>}</div>)}</div>:<EmptyState title="Your work will appear here"/>}</Panel></div>}
      {view==='materials'&&<div className="content-stack"><Panel title="Learning resources">{data.curriculumMaterials.length?<div className="panel-body">{data.curriculumMaterials.map((item:any)=><div className="activity-row" key={item.id}><BookOpen size={22}/><div className="flex-1"><strong>{item.title}</strong><p>{item.description}</p></div><a className="panel-link" href={item.url} target="_blank" rel="noopener noreferrer">Open resource<ExternalLink size={15}/></a></div>)}</div>:<EmptyState title="A world of learning awaits" description="Resources shared by your teachers will appear here."/>}</Panel><Panel title="My library loans" href="/student/library">{data.borrowedBooks.length?<div className="table-wrap"><table><thead><tr><th scope="col">Book</th><th scope="col">Author</th><th scope="col">Due</th><th scope="col">Status</th></tr></thead><tbody>{data.borrowedBooks.map((loan:any)=><tr key={loan.id}><td>{loan.book.title}</td><td>{loan.book.author}</td><td>{dateLabel(loan.dueDate)}</td><td><StatusPill value={loan.status}/></td></tr>)}</tbody></table></div>:<EmptyState title="Your next book is waiting" description="Borrowed library books will appear here."/>}</Panel></div>}
      {view==='profile'&&<Panel title="My school profile" subtitle="Contact the school office to update your details"><div className="panel-body form-grid">{Object.entries({'Student':profile.firstName+' '+profile.lastName,'Admission no.':profile.admissionNumber,'Class':profile.class?.name||'Not assigned','School':profile.school,'Date of birth':dateLabel(profile.dateOfBirth),'Email':profile.email||'Not provided'}).map(([label,value])=><div key={label}><p className="muted text-xs">{label}</p><p className="font-semibold text-sm mt-1">{String(value)}</p></div>)}</div></Panel>}
    </>}
    <dialog ref={dialog} className="submission-dialog" aria-labelledby="assignment-title" onCancel={event=>{if(busy)event.preventDefault();else setAssignment(null);}}>{assignment&&<><div className="modal-header"><div><span className="eyebrow">ASSIGNMENT SUBMISSION</span><h2 id="assignment-title" className="mt-2">{assignment.title}</h2></div><button className="icon-button" disabled={busy} aria-label="Close submission form" onClick={()=>setAssignment(null)}><X size={18}/></button></div><form className="space-y-5 p-6" onSubmit={submit}>{error&&<div className="state-box" role="alert">{error}</div>}<p className="muted text-sm whitespace-pre-wrap">{assignment.description}</p><div className="field"><label htmlFor="submission">Your work</label><textarea id="submission" rows={5} maxLength={10000} autoFocus disabled={busy} value={text} onChange={event=>setText(event.target.value)}/></div><div className="field"><label htmlFor="notebook-files">Notebook photos or PDF</label><input id="notebook-files" type="file" accept="image/jpeg,image/png,application/pdf" multiple disabled={busy} aria-describedby="notebook-help" onChange={event=>{chooseFiles(Array.from(event.target.files||[]));event.target.value='';}}/><p id="notebook-help" className="muted text-sm">Up to 5 JPG, PNG or PDF files, 5 MB each. Add text, files, or both. You can edit until your teacher grades the work.</p></div>
      {(retained.length>0||files.length>0)&&<ul className="space-y-2" aria-label="Attached notebook files">{retained.map(file=><li key={file.id} className="flex items-center gap-3"><span className="break-all flex-1">{file.name} (saved)</span><button type="button" disabled={busy} className="panel-link" aria-label={'Remove '+file.name} onClick={()=>setRetained(previous=>previous.filter(item=>item.id!==file.id))}>Remove</button></li>)}{files.map((file,index)=><li key={index} className="flex items-center gap-3"><span className="break-all flex-1">{file.name}</span><button type="button" disabled={busy} className="panel-link" aria-label={'Remove '+file.name} onClick={()=>setFiles(previous=>previous.filter((_,i)=>i!==index))}>Remove</button></li>)}</ul>}
      <Button type="submit" fullWidth isLoading={busy} disabled={!text.trim()&&!files.length&&!retained.length} leftIcon={<Send size={16}/>}>Submit assignment</Button></form></>}</dialog>
  </>;
}
