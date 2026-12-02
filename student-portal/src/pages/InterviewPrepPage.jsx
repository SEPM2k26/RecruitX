import { useMemo, useState } from 'react';
import { BookOpenCheck, CheckCircle2, ChevronRight, RotateCcw } from 'lucide-react';
import { PageHeading, Pill } from '../components/UI.jsx';

const rounds = {
  Aptitude: {
    intro: 'Work calmly, write down what you know, and check units and assumptions before choosing an answer.',
    questions: [
      ['How would you approach a time-and-work problem?', 'Define the work as one unit, convert each person’s rate to work per time, then combine rates. Check that the final time has the right units.'],
      ['A data set has an outlier. What happens to its mean and median?', 'The mean is pulled toward the outlier. The median is usually less affected because it depends on the middle position.'],
      ['How do you manage a timed reasoning section?', 'Scan the section, answer the questions you can do confidently, mark harder ones, and return if time remains.'],
    ],
  },
  Technical: {
    intro: 'Explain your reasoning out loud. Start with a simple correct solution, then discuss edge cases and improvements.',
    questions: [
      ['How would you find whether a string is a palindrome?', 'Compare characters from both ends moving inward, or normalize and compare with the reversed string. Mention how you handle spaces and letter case.'],
      ['What is the difference between an array and a linked list?', 'Arrays support fast indexed access but may need shifting for inserts. Linked lists use nodes and links, so insertions can be easier at a known position but indexed access is slower.'],
      ['Walk through a project you built and one choice you would change.', 'Describe the problem, your contribution, the design choice, the result, and one specific improvement you would make with what you know now.'],
    ],
  },
  HR: {
    intro: 'Use real examples. Keep answers clear and specific, and take a moment to think before you begin.',
    questions: [
      ['Tell me about a project or activity you are proud of.', 'Give the context, what you personally did, a challenge you handled, and what you learned.'],
      ['Tell me about a time you worked through a disagreement.', 'Explain the shared goal, how you listened, what action you took, and the outcome. Avoid blaming the other person.'],
      ['What would you like to learn in your first year?', 'Connect a realistic learning goal to the role and explain how you would seek feedback and practice.'],
    ],
  },
};

export default function InterviewPrepPage() {
  const [round, setRound] = useState('Aptitude');
  const [answers, setAnswers] = useState({});
  const [shown, setShown] = useState({});
  const [ratings, setRatings] = useState({});
  const prompts = useMemo(() => rounds[round].questions, [round]);
  const reset = () => { setAnswers({}); setShown({}); setRatings({}); };
  return <div>
    <PageHeading eyebrow="Practice space" title="Interview preparation" description="Try a few common questions by round. Your notes stay in this browser tab and are not sent to recruiters." action={<button onClick={reset} className="btn btn-secondary py-2 text-xs"><RotateCcw size={14}/> Start fresh</button>} />
    <div className="grid gap-5 xl:grid-cols-[250px_1fr]">
      <aside className="card h-fit p-5"><h2 className="font-extrabold">Choose a round</h2><div className="mt-3 space-y-2">{Object.keys(rounds).map((name) => <button key={name} onClick={() => setRound(name)} className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-sm font-bold ${round === name ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line hover:bg-paper'}`}>{name}<ChevronRight size={15}/></button>)}</div><p className="mt-5 text-xs leading-5 text-muted">Practice tip</p><p className="mt-1 text-sm leading-6">{rounds[round].intro}</p></aside>
      <section className="space-y-4">{prompts.map(([question, tip], index) => { const key = `${round}-${index}`; return <article className="card p-5 md:p-6" key={key}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-widest text-brand">Question {index + 1}</p><h2 className="mt-2 text-lg font-extrabold">{question}</h2></div><Pill tone="blue">{round}</Pill></div>
        <label className="mt-4 block text-xs font-bold text-muted" htmlFor={`answer-${index}`}>Your practice notes</label><textarea id={`answer-${index}`} className="field mt-2 min-h-28 resize-y" placeholder="Write a few points you would say…" value={answers[key] || ''} onChange={(event) => setAnswers((current) => ({ ...current, [key]: event.target.value }))}/>
        <div className="mt-3 flex flex-wrap items-center gap-2"><button className="btn btn-secondary py-2 text-xs" onClick={() => setShown((current) => ({ ...current, [key]: !current[key] }))}>{shown[key] ? 'Hide sample guidance' : 'Show sample guidance'}</button><span className="ml-auto text-xs font-semibold text-muted">How ready do you feel?</span>{['Practice more', 'Getting there', 'Ready'].map((rating) => <button key={rating} onClick={() => setRatings((current) => ({ ...current, [key]: rating }))} className={`rounded-full border px-2.5 py-1 text-xs ${ratings[key] === rating ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line text-muted'}`}>{rating}</button>)}</div>
        {shown[key] && <div className="mt-4 rounded-xl bg-[#f5f8f4] p-4"><p className="flex items-center gap-2 text-sm font-bold text-brand-dark"><BookOpenCheck size={16}/> Points to consider</p><p className="mt-2 text-sm leading-6 text-muted">{tip}</p></div>}
        {ratings[key] === 'Ready' && <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-brand"><CheckCircle2 size={15}/> Marked ready for now</p>}
      </article>; })}</section>
    </div>
  </div>;
}
