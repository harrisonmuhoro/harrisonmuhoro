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
for (const day of days) {
  if (day.count > 0) {
    runningStreak = previousDate && dateAtOffset(previousDate, 1) === day.date
      ? runningStreak + 1
      : 1;
    longestStreak = Math.max(longestStreak, runningStreak);
  } else {
    runningStreak = 0;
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
  <desc id="desc">${currentStreak} day current streak, ${longestStreak} day longest streak, ${total} contributions in the last year. Dates evaluated in ${timezone}.</desc>
  <rect width="495" height="185" rx="10" fill="#0d1117" stroke="#30363d"/>
  <g font-family="Segoe UI, Ubuntu, Arial, sans-serif" text-anchor="middle">
    <text x="247.5" y="30" fill="#58a6ff" font-size="17" font-weight="700">GitHub Contribution Streak</text>
    <g fill="#c9d1d9">
      <text x="95" y="83" font-size="31" font-weight="700">${currentStreak}</text>
      <text x="247.5" y="83" font-size="31" font-weight="700">${longestStreak}</text>
      <text x="400" y="83" font-size="31" font-weight="700">${total}</text>
      <text x="95" y="108" font-size="12">Current streak</text>
      <text x="247.5" y="108" font-size="12">Longest streak (year)</text>
      <text x="400" y="108" font-size="12">Contributions (year)</text>
    </g>
    <g fill="#8b949e" font-size="10">
      <text x="95" y="132">${currentStreak ? `Through ${dateLabel(streakEndDate)}` : "No active streak today"}</text>
      <text x="247.5" y="132">Last 12 months</text>
      <text x="400" y="132">GitHub contribution calendar</text>
    </g>
    <text x="247.5" y="163" fill="#6e7681" font-size="10">Updated ${new Intl.DateTimeFormat("en", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(now)} · ${timezone}</text>
  </g>
</svg>
`;

await writeFile("profile/streak.svg", svg, "utf8");
console.log(`Generated streak card: current=${currentStreak}, longest=${longestStreak}, total=${total}, date=${today} (${timezone})`);
