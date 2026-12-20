import { writeFile } from "node:fs/promises";

const username = process.env.GITHUB_USERNAME || "harrisonmuhoro";
const token = process.env.GITHUB_TOKEN;
const timezone = "Africa/Nairobi"; // Contribution dates are evaluated against Kenya local date.

if (!token) throw new Error("GITHUB_TOKEN is required.");

const now = new Date();
const localDate = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const today = localDate(now);
const from = new Date(now.getTime() - 366 * 24 * 60 * 60 * 1000).toISOString();
const to = now.toISOString();

const query = `
  query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "harrisonmuhoro-profile-streak",
  },
  body: JSON.stringify({ query, variables: { login: username, from, to } }),
});

if (!response.ok) {
  throw new Error(`GitHub GraphQL request failed: ${response.status} ${await response.text()}`);
}

const payload = await response.json();
if (payload.errors?.length) {
  throw new Error(payload.errors.map((error) => error.message).join("; "));
}

const calendar = payload.data?.user?.contributionsCollection?.contributionCalendar;
if (!calendar) throw new Error(`No contribution calendar returned for ${username}.`);

const days = calendar.weeks
  .flatMap((week) => week.contributionDays)
  .map((day) => ({ date: day.date.slice(0, 10), count: day.contributionCount }))
  .sort((a, b) => a.date.localeCompare(b.date));

const counts = new Map(days.map((day) => [day.date, day.count]));
const dateAtOffset = (date, offset) => {
  const copy = new Date(date + "T12:00:00Z");
  copy.setUTCDate(copy.getUTCDate() + offset);
  return copy.toISOString().slice(0, 10);
};

let activeDate = counts.get(today) > 0 ? today : dateAtOffset(today, -1);
const streakEndDate = activeDate;
let currentStreak = 0;
while ((counts.get(activeDate) || 0) > 0) {
  currentStreak += 1;
  activeDate = dateAtOffset(activeDate, -1);
}

let longestStreak = 0;
let runningStreak = 0;
let previousDate = null;
let runningStartDate = null;
let longestStartDate = null;
let longestEndDate = null;

for (const day of days) {
  const isConsecutive = previousDate && dateAtOffset(previousDate, 1) === day.date;

  if (day.count > 0) {
    if (runningStreak === 0 || !isConsecutive) {
      runningStreak = 0;
      runningStartDate = day.date;
    }

    runningStreak += 1;

    if (runningStreak > longestStreak) {
      longestStreak = runningStreak;
      longestStartDate = runningStartDate;
      longestEndDate = day.date;
    }
  } else {
    runningStreak = 0;
    runningStartDate = null;
  }

  previousDate = day.date;
}

const total = calendar.totalContributions;
const dateLabel = (value) => new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
}).format(new Date(value + "T12:00:00Z"));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="185" viewBox="0 0 495 185" role="img" aria-labelledby="title desc">
  <title id="title">Harrison Muhoro's GitHub contribution streak</title>
  <desc id="desc">${total} contributions in the last year, a ${currentStreak} day current streak, and a ${longestStreak} day longest streak. Updated in ${timezone}.</desc>
  <rect width="495" height="185" rx="10" fill="#0d1117" stroke="#30363d"/>
  <g font-family="Segoe UI, Ubuntu, Arial, sans-serif">
    <line x1="165" y1="28" x2="165" y2="145" stroke="#6e7681" stroke-width="1.5"/>
    <line x1="330" y1="28" x2="330" y2="145" stroke="#6e7681" stroke-width="1.5"/>
    <g text-anchor="middle">
      <text x="82" y="76" fill="#1683ff" font-size="27" font-weight="700">${total}</text>
      <text x="82" y="103" fill="#2878d8" font-size="12">Total Contributions</text>
      <text x="82" y="126" fill="#6e9a9a" font-size="10">Last 12 months</text>
    </g>
    <g>
      <circle cx="247.5" cy="71" r="40" fill="none" stroke="#123e78" stroke-width="5"/>
      <circle cx="247.5" cy="71" r="40" fill="none" stroke="#087cff" stroke-width="5" stroke-linecap="round" stroke-dasharray="224 252" transform="rotate(-90 247.5 71)"/>
      <path d="M247.5 20 C240 28 244 34 247.5 36 C251 33 253 28 250 23 C260 31 258 42 249 45 C239 45 235 35 242 28 C241 34 244 36 247.5 36" fill="none" stroke="#1683ff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="247.5" y="79" fill="#1683ff" font-size="26" font-weight="700" text-anchor="middle">${currentStreak}</text>
      <text x="247.5" y="112" fill="#1683ff" font-size="12" font-weight="700" text-anchor="middle">Current Streak</text>
      <text x="247.5" y="135" fill="#6e9a9a" font-size="10" text-anchor="middle">${currentStreak ? `${dateLabel(dateAtOffset(streakEndDate, -(currentStreak - 1)))} - ${dateLabel(streakEndDate)}` : "No active streak"}</text>
    </g>
    <g text-anchor="middle">
      <text x="412" y="76" fill="#1683ff" font-size="27" font-weight="700">${longestStreak}</text>
      <text x="412" y="103" fill="#2878d8" font-size="12">Longest Streak</text>
      <text x="412" y="126" fill="#6e9a9a" font-size="10">${longestStartDate ? `${dateLabel(longestStartDate)} - ${dateLabel(longestEndDate)}` : "No streak recorded"}</text>
    </g>
    <text x="247.5" y="169" fill="#6e7681" font-size="10" text-anchor="middle">Updated ${new Intl.DateTimeFormat("en", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(now)} · ${timezone}</text>
  </g>
</svg>`;

await writeFile("profile/streak.svg", svg, "utf8");
console.log(`Generated streak card: current=${currentStreak}, longest=${longestStreak}, total=${total}, date=${today} (${timezone})`);
