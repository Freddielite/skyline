// Citizens with stories (0.9.11): tap a person on the street and a card tells who they are. Everything on the card is
// worked out from the real city: where they live and work, how they travel, and what is actually wrong around their
// home (no power, no water, pollution, crime, a long commute, no job). The same lines appear now and then in the news.
import { hash } from './util.js';
import { N, T } from './world.js';

const FIRST = ['Ada', 'Tunde', 'Maria', 'Chen', 'Amara', 'Jamal', 'Sofia', 'Kofi', 'Elena', 'Raj', 'Zainab', 'Luca', 'Ngozi', 'Omar', 'Hana', 'Daniel', 'Fatima', 'Mateo', 'Yuki', 'Chidi', 'Grace', 'Ivan', 'Leila', 'Samuel', 'Priya', 'Emeka', 'Anna', 'Tariq', 'Bisi', 'Noah', 'Mei', 'Femi', 'Clara', 'Idris', 'Lena', 'Kwame', 'Sara', 'Victor', 'Aisha', 'Jon'];
const LAST = ['Okafor', 'Silva', 'Chen', 'Adeyemi', 'Khan', 'Novak', 'Mensah', 'Rossi', 'Ibrahim', 'Larsen', 'Garcia', 'Nwosu', 'Haddad', 'Tanaka', 'Bello', 'Costa', 'Reyes', 'Mwangi', 'Petrov', 'Singh', 'Moreno', 'Eze', 'Walker', 'Dubois', 'Yusuf', 'Ferreira', 'Sato', 'Okoye', 'Ali', 'Hughes'];
const SHOP = ['Shop assistant', 'Cashier', 'Baker', 'Pharmacist', 'Barista', 'Shop manager'];
const OFFICE = ['Accountant', 'Office clerk', 'Software developer', 'Analyst', 'Architect', 'Manager'];
const FACTORY = ['Machine operator', 'Warehouse worker', 'Forklift driver', 'Electrician', 'Welder', 'Foreman'];
const pick = (a, h) => a[Math.floor(h * a.length) % a.length];

const sid = (g, a) => (a.sid || (g.sidN = (g.sidN || 0) + 1, (a.sid = g.sidN)));

// Who they are: a stable name, a role and an age for this person.
export function who(g, a) {
  const s = sid(g, a), w = g.world, name = pick(FIRST, hash(s, 1, 11)) + ' ' + pick(LAST, hash(s, 2, 12));
  let role, job, age;
  if (a.work) {
    const k = w.kind[a.work.i], l = w.level[a.work.i] || 1;
    job = k === T.IND ? pick(FACTORY, hash(s, 3, 13)) : l >= 3 ? pick(OFFICE, hash(s, 3, 13)) : pick(SHOP, hash(s, 3, 13));
    role = 'worker'; age = 21 + Math.floor(hash(s, 4, 14) * 41);
  } else {
    const r = hash(s, 5, 15);
    if (r < 0.3) { role = 'student'; job = 'Student'; age = 17 + Math.floor(hash(s, 4, 14) * 7); }
    else if (r < 0.6) { role = 'retired'; job = 'Retired'; age = 63 + Math.floor(hash(s, 4, 14) * 20); }
    else { role = 'looking'; job = 'Looking for work'; age = 24 + Math.floor(hash(s, 4, 14) * 35); }
  }
  return { name, first: name.split(' ')[0], role, job, age };
}

const dist = (a) => (a.work ? Math.abs(a.work.x - a.home.x) + Math.abs(a.work.y - a.home.y) : 0);

// What they are doing right now
export function doing(a) {
  switch (a.st) {
    case 'toWork': return 'On the way to work';
    case 'toHome': return 'Heading home';
    case 'toOut': return 'Heading out';
    case 'out': return 'Out in town';
    case 'work': return 'At work';
    case 'home': return 'At home';
    case 'waiting': return a.plan && a.plan.metro ? 'Waiting for the metro' : 'Waiting for the bus';
    case 'toStop': return 'Walking to the bus stop';
    case 'toMetro': return 'Walking to the metro';
    case 'fromStop': return 'Walking on from the stop';
    default: return 'Out and about';
  }
}
const travel = (a) => (a.plan ? (a.plan.metro ? 'By metro' : 'By bus') : a.ped ? 'On foot' : 'By car');

// What is on their mind: the worst real problem near them, or something good to say
export function concern(g, a, p) {
  const s = g.sim, h = a.home.i;
  if (!s.pw[h] && s.pw.length) return { bad: true, text: 'We keep losing power at home.' };
  if (!s.wt[h] && s.wt.length) return { bad: true, text: 'There is no running water at our place.' };
  if (p.role === 'looking') return { bad: true, text: "I've been looking for work for months." };
  if (s.crime[h] > 40) return { bad: true, text: "I don't feel safe walking home at night." };
  if (s.poll[h] > 28) return { bad: true, text: 'The air near our street is awful.' };
  if (a.work && dist(a) > 14) return { bad: true, text: 'My commute is far too long.' };
  if (s.jam && s.jam[h] > 0.5) return { bad: true, text: 'The traffic outside our door never ends.' };
  if (s.happiness >= 70) return { bad: false, text: 'I love living here.' };
  if (p.role === 'student') return { bad: false, text: 'It is a good city to study in.' };
  return { bad: false, text: 'It is a decent place to live.' };
}

export function mood(g, a, p, c) {
  let m = g.sim.happiness + (hash(sid(g, a), 6, 16) - 0.5) * 24;
  if (p.role === 'looking') m -= 18; if (c.bad) m -= 8; if (a.work && dist(a) > 14) m -= 6;
  m = Math.max(0, Math.min(100, m));
  return m >= 75 ? 'Happy' : m >= 55 ? 'Content' : m >= 35 ? 'Fed up' : 'Miserable';
}

// The card for the Inspector (same shape as a building's)
export function personInfo(g, a) {
  if (!a.home || !g.agents.list.includes(a)) return null;
  const p = who(g, a), c = concern(g, a, p), d = dist(a);
  return {
    title: p.name, sub: `${p.age} · ${p.job}`, why: `“${c.text}”`, good: !c.bad,
    rows: [
      { label: 'Right now', value: doing(a) },
      { label: 'Getting around', value: travel(a) },
      { label: 'Commute', value: a.work ? `${d} tiles from home to work` : 'No job to go to' },
      { label: 'Mood', value: mood(g, a, p, c) },
    ],
  };
}

// A line for the news: someone with a real complaint (or, now and then, something nice to say)
export function quote(g) {
  const list = g.agents.list; if (!list.length || !g.sim.pw) return null;
  let best = null;
  for (let t = 0; t < 14; t++) {
    const a = list[Math.floor(Math.random() * list.length)]; if (!a.home) continue;
    const p = who(g, a), c = concern(g, a, p);
    if (c.bad) { best = { a, p, c }; break; }
    if (!best && Math.random() < 0.25) best = { a, p, c };
  }
  return best ? `“${best.c.text}” — ${best.p.first}, ${best.p.job.toLowerCase()}` : null;
}
