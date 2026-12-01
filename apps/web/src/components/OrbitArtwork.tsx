import { BookOpen, GraduationCap, HeartHandshake, School, Sparkles } from 'lucide-react';
import { BrandMark } from './BrandIdentity';

/** CSS-built artwork stays crisp and follows every brand without external assets. */
export function OrbitArtwork({ compact = false }: { compact?: boolean }) {
  return <div className={'orbit-artwork ' + (compact ? 'orbit-compact' : '')} aria-hidden="true">
    <div className="orbit-grid"/><div className="orbit-halo"/><div className="orbit-ring orbit-ring-outer"/><div className="orbit-ring orbit-ring-middle"/><div className="orbit-ring orbit-ring-inner"/>
    <div className="orbit-core"><BrandMark/><span>EVERYTHING<br/>CONNECTED</span></div>
    <div className="orbit-satellite satellite-school"><span><School size={19}/></span><div><strong>One school.</strong><small>Infinite possibilities.</small></div></div>
    <div className="orbit-satellite satellite-learning"><span><BookOpen size={19}/></span><div><strong>Learning, in motion.</strong><small>Every learner supported.</small></div></div>
    <div className="orbit-satellite satellite-family"><span><HeartHandshake size={19}/></span><div><strong>Closer together.</strong><small>Teams. Students. Families.</small></div></div>
    <span className="orbit-spark orbit-spark-one"><Sparkles size={16}/></span><span className="orbit-spark orbit-spark-two"><GraduationCap size={20}/></span>
  </div>;
}
