// Sample data + aggregations for the Demo Dash (vacancy analytics demo).
// Everything here is generated: a seeded random generator gives the same
// 800 vacancies on every load, spread over the last 12 months up to today.

const COMPANIES = [
  "TechFlow Inc", "DataSphere Corp", "CloudNine Systems", "NexGen Solutions", "Vertex Innovations", "Apex Digital",
  "Prism Technologies", "Quantum Labs", "Synapse Networks", "Horizon Computing", "Atlas Software", "Cipher Security",
  "Nova Platforms", "Zenith Cloud", "Pinnacle Data", "Fusion Dynamics", "Stratos Tech", "Echo Systems", "Lumina Corp",
  "Kinetic Labs", "Optima Solutions", "Pulse Ventures", "Helix Innovations", "Orbit Tech", "Core Digital",
  "Vector Systems", "Bridge Computing", "Axis Platforms", "Catalyst Labs", "Drift Technologies",
];
export const INDUSTRIES = ["IT Services", "Finance", "Healthcare", "Manufacturing", "Retail", "Education", "Energy"];
const DESIGNATIONS = [
  "Software Engineer", "Data Analyst", "Product Manager", "UX Designer", "DevOps Engineer", "Sales Manager",
  "Marketing Lead", "HR Specialist", "Finance Analyst", "System Admin", "Cloud Architect", "Security Engineer",
  "QA Engineer", "Business Analyst", "Project Manager", "Full Stack Developer", "Data Scientist", "Network Engineer",
  "Content Strategist", "Operations Manager", "Mobile Developer", "Backend Engineer", "Frontend Developer",
  "ML Engineer", "Scrum Master",
];
const SKILLS = [
  "React", "Python", "AWS", "SQL", "Java", "Node.js", "Kubernetes", "Machine Learning", "Tableau", "Docker",
  "Angular", "Go", "Azure", "NoSQL", "C++", "TensorFlow", "Spark", "Figma", "Salesforce", "Terraform",
];
const CITIES = {
  Maharashtra: ["Mumbai", "Pune", "Nagpur"],
  Karnataka: ["Bengaluru", "Mysuru"],
  Delhi: ["New Delhi"],
  "Tamil Nadu": ["Chennai", "Coimbatore"],
  Telangana: ["Hyderabad"],
  Gujarat: ["Ahmedabad", "Surat", "Vadodara"],
  Rajasthan: ["Jaipur", "Udaipur"],
  "Uttar Pradesh": ["Noida", "Lucknow"],
  "West Bengal": ["Kolkata"],
  Haryana: ["Gurugram", "Faridabad"],
};
const STATES = Object.keys(CITIES);
const RECRUITERS = ["Aarti Sharma", "Rohit Verma", "Neha Gupta", "Vikram Singh", "Priya Nair", "Arjun Mehta"];
const SOURCES = ["LinkedIn", "Naukri", "Company Website", "Referral", "Indeed", "Walk-in"];
const DESIG_W = [15, 12, 18, 10, 14, 8, 11, 9, 7, 13, 10, 8, 12, 14, 9, 16, 11, 8, 10, 13, 9, 11, 7, 14, 10];
const SKILL_W = [18, 14, 12, 16, 10, 13, 9, 11, 8, 12, 7, 9, 11, 8, 10, 7, 9, 12, 8, 10];

export const OPEN_STATUSES = ["Open", "In Progress"];
export const SLA_DAYS = 30;

const DAY = 864e5;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysBetween = (a, b) => Math.floor((new Date(b) - new Date(a)) / DAY);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);

// Last 12 months as "YYYY-MM", oldest first, ending with the current month.
const lastMonths = (today) =>
  Array.from({ length: 12 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() - 11 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

export const monthLabel = (m) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
};

export const generateDemoData = (count = 800) => {
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const pickWeighted = (a, w) => {
    let r = rand() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < a.length; i++) {
      r -= w[i];
      if (r <= 0) return a[i];
    }
    return a[a.length - 1];
  };

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayIso = iso(today);
  const months = lastMonths(today);

  const vacancies = Array.from({ length: count }, (_, i) => {
    const month = pick(months);
    const [y, mo] = month.split("-").map(Number);
    // In the current month, post only on days up to today.
    const lastDay = y === today.getFullYear() && mo === today.getMonth() + 1 ? today.getDate() : 28;
    const posted = new Date(y, mo - 1, Math.floor(rand() * lastDay) + 1);
    const postedDate = iso(posted);
    const slaDays = Math.floor(rand() * 45) + 15;

    const filled = rand() > 0.25;
    const cancelled = !filled && rand() > 0.85;
    const inProgress = !filled && !cancelled && rand() > 0.6;
    const late = !filled && !cancelled && !inProgress && rand() > 0.5;

    let closedDate = null;
    let timeToFill = null;
    let status = "Open";
    if (filled) {
      closedDate = addDays(posted, Math.floor(rand() * slaDays) + 5);
      if (closedDate > today) closedDate = today;
      timeToFill = daysBetween(postedDate, iso(closedDate));
      closedDate = iso(closedDate);
      status = "Filled";
    } else if (cancelled) status = "Cancelled";
    else if (inProgress) status = "In Progress";
    else if (late) status = "Too Late to Fill";

    const state = pick(STATES);
    const positionsPosted = Math.floor(rand() * 8) + 1;
    const positionsFilled =
      status === "Filled" ? Math.floor(rand() * positionsPosted) + 1 : status === "In Progress" ? Math.floor(rand() * positionsPosted * 0.4) : 0;
    const vacancyAge = daysBetween(postedDate, todayIso);

    return {
      vacancyId: `VAC-${String(i + 1).padStart(4, "0")}`,
      jobId: `JOB-${String(i + 1).padStart(4, "0")}`,
      postedDate,
      requiredFillDate: iso(addDays(posted, slaDays)),
      closedDate,
      status,
      company: pick(COMPANIES),
      industry: pick(INDUSTRIES),
      designation: pickWeighted(DESIGNATIONS, DESIG_W),
      skill: pickWeighted(SKILLS, SKILL_W),
      state,
      city: pick(CITIES[state]),
      positionsPosted,
      positionsFilled,
      // Annual CTC in rupees: 3 to 18 lakh, rounded to the thousand.
      offeredSalary: Math.round((3e5 + rand() * 15e5) / 1000) * 1000,
      recruiter: pick(RECRUITERS),
      sourceChannel: pick(SOURCES),
      month,
      vacancyAge,
      timeToFill,
      tooLateToFill:
        status === "Too Late to Fill" ||
        (status === "Open" && vacancyAge > SLA_DAYS) ||
        (status === "Filled" && timeToFill > SLA_DAYS),
    };
  });

  return {
    vacancies,
    months,
    today: todayIso,
    options: {
      month: months,
      industry: INDUSTRIES,
      state: STATES,
      skill: SKILLS,
      designation: [...DESIGNATIONS].sort(),
      company: [...COMPANIES].sort(),
    },
  };
};

// ---- Aggregations ----------------------------------------------------------

export const openPositions = (v) => (OPEN_STATUSES.includes(v.status) ? v.positionsPosted - v.positionsFilled : 0);
export const fillRate = (posted, filled) => (posted > 0 ? Math.round((filled / posted) * 1000) / 10 : 0);
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// Sum of positions posted per value of `key`, largest first.
export const topBy = (rows, key, limit) => {
  const totals = {};
  rows.forEach((v) => {
    totals[v[key]] = (totals[v[key]] || 0) + v.positionsPosted;
  });
  return Object.entries(totals)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
};

// Per-group roll-up used by the Top Paid, Overview and Companies views.
export const groupStats = (rows, key) => {
  const groups = {};
  rows.forEach((v) => {
    const g = (groups[v[key]] ||= { name: v[key], jobs: 0, posted: 0, filled: 0, open: 0, tooLate: 0, salaries: [], ttf: [] });
    g.jobs += 1;
    g.posted += v.positionsPosted;
    g.filled += v.positionsFilled;
    g.open += openPositions(v);
    if (v.tooLateToFill) g.tooLate += 1;
    g.salaries.push(v.offeredSalary);
    if (v.timeToFill !== null) g.ttf.push(v.timeToFill);
  });
  return Object.values(groups).map(({ salaries, ttf, ...g }) => {
    const rate = fillRate(g.posted, g.filled);
    return {
      ...g,
      count: salaries.length,
      avgSalary: Math.round(avg(salaries)),
      maxSalary: Math.max(...salaries),
      avgTtf: Math.round(avg(ttf)),
      fillRate: rate,
      health: g.tooLate > 5 || rate < 40 ? "Too Late to Fill" : g.tooLate > 2 || rate < 60 ? "At Risk" : "On Time",
    };
  });
};

export const kpis = (rows) => {
  const posted = rows.reduce((s, v) => s + v.positionsPosted, 0);
  const filled = rows.reduce((s, v) => s + v.positionsFilled, 0);
  const ttf = rows.filter((v) => v.timeToFill !== null).map((v) => v.timeToFill);
  return {
    vacancies: rows.length,
    posted,
    filled,
    fillRate: fillRate(posted, filled),
    open: rows.reduce((s, v) => s + openPositions(v), 0),
    tooLate: rows.filter((v) => v.tooLateToFill).length,
    avgTtf: Math.round(avg(ttf) * 10) / 10,
  };
};

export const AGING_BUCKETS = [
  { label: "0–7 days", min: 0, max: 7 },
  { label: "8–15 days", min: 8, max: 15 },
  { label: "16–30 days", min: 16, max: 30 },
  { label: "31–45 days", min: 31, max: 45 },
  { label: "45+ days", min: 46, max: Infinity },
];

export const agingDistribution = (rows) =>
  AGING_BUCKETS.map((b) => ({
    name: b.label,
    value: rows.filter((v) => OPEN_STATUSES.includes(v.status) && v.vacancyAge >= b.min && v.vacancyAge <= b.max).reduce((s, v) => s + openPositions(v), 0),
  }));

export const monthlySeries = (rows, months) =>
  months.map((m) => {
    const mv = rows.filter((v) => v.month === m);
    return {
      name: monthLabel(m),
      posted: mv.reduce((s, v) => s + v.positionsPosted, 0),
      tooLate: mv.filter((v) => v.tooLateToFill).length,
    };
  });

export const formatINR = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
// Compact rupees for axes and tiles: 6.4 L, 1.2 Cr.
export const formatLakh = (n) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(1)} Cr` : `₹${(n / 1e5).toFixed(1)} L`);
