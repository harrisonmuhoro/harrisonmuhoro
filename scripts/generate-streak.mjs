import { writeFile } from "node:fs/promises";

const username = process.env.GITHUB_USERNAME || "harrisonmuhoro";
const token = process.env.GITHUB_TOKEN;
const timezone = "Africa/Nairobi";

if (!token) throw new Error("GITHUB_TOKEN is required.");

const now = new Date();
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(now);

async function githubGraphQL(query, variables = {}) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "harrisonmuhoro-profile-streak",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL request failed: ${response.status} ${await response.text()}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).join("; "));
  }
  return payload.data;
}

const profileQuery = `
  query($login: String!) {
    user(login: $login) {
      createdAt
    }
  }
`;
const profile = await githubGraphQL(profileQuery, { login: username });
const accountCreatedAt = new Date(profile.user.createdAt);
if (Number.isNaN(accountCreatedAt.getTime())) {
  throw new Error("GitHub returned an invalid account creation date.");
}

const contributionQuery = `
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

// Fetch the account's full contribution history in <=365-day windows.
const allDays = [];
let windowStart = new Date(accountCreatedAt);
while (windowStart < now) {
  const windowEnd = new Date(Math.min(
    windowStart.getTime() + 364 * 24 * 60 * 60 * 1000,
    now.getTime(),
  ));
  const data = await githubGraphQL(contributionQuery, {
    login: username,
    from: windowStart.toISOString(),
    to: windowEnd.toISOString(),
  });
  const calendar = data.user?.contributionsCollection?.contributionCalendar;
  if (!calendar) throw new Error("GitHub did not return a contribution calendar.");
  allDays.push(...calendar.weeks.flatMap((week) => week.contributionDays));
  windowStart = new Date(windowEnd.getTime() + 1000);
}

const days = [...new Map(
  allDays.map((day) => [day.date.slice(0, 10), {
    date: day.date.slice(0, 10),
    count: day.contributionCount,
  }]),
).values()].sort((a, b) => a.date.localeCompare(b.date));
const total = days.reduce((sum, day) => sum + day.count, 0);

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

const shortDate = (value) => new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
}).format(new Date(value + "T12:00:00Z"));

const fullDate = (value) => new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
}).format(value);

const accountStartLabel = fullDate(accountCreatedAt);
const updatedLabel = new Intl.DateTimeFormat("en", {
  timeZone: timezone,
  dateStyle: "medium",
  timeStyle: "short",
}).format(now);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="185" viewBox="0 0 495 185" role="img" aria-labelledby="title desc">
  <title id="title">Harrison Muhoro's GitHub contribution streak</title>
  <desc id="desc">${total} contributions since ${accountStartLabel}, a ${currentStreak} day current streak, and a ${longestStreak} day longest streak. Updated in ${timezone}.</desc>
  <rect width="495" height="185" rx="10" fill="#0d1117" stroke="#30363d"/>
  <g font-family="Segoe UI, Ubuntu, Arial, sans-serif">
    <line x1="165" y1="24" x2="165" y2="140" stroke="#6e7681" stroke-width="1.5"/>
    <line x1="330" y1="24" x2="330" y2="140" stroke="#6e7681" stroke-width="1.5"/>

    <g text-anchor="middle">
      <text x="82" y="76" fill="#1683ff" font-size="27" font-weight="700">${total}</text>
      <text x="82" y="101" fill="#2878d8" font-size="11">Total Contributions</text>
      <text x="82" y="125" fill="#6e9a9a" font-size="10">${accountStartLabel} - Present</text>
    </g>

    <g text-anchor="middle">
      <circle cx="247.5" cy="65" r="34" fill="none" stroke="#123e78" stroke-width="5"/>
      <circle cx="247.5" cy="65" r="34" fill="none" stroke="#087cff" stroke-width="5" stroke-linecap="round" stroke-dasharray="190 214" transform="rotate(-90 247.5 65)"/>
      <path d="M247.5 17 C240 25 243 32 247.5 35 C252 31 253 26 250 21 C259 28 258 39 249 42 C240 42 236 33 242 26 C241 31 244 34 247.5 35" fill="none" stroke="#1683ff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="247.5" y="74" fill="#1683ff" font-size="25" font-weight="700">${currentStreak}</text>
      <text x="247.5" y="116" fill="#1683ff" font-size="12" font-weight="700">Current Streak</text>
      <text x="247.5" y="135" fill="#6e9a9a" font-size="10">${currentStreak ? `${shortDate(dateAtOffset(streakEndDate, -(currentStreak - 1)))} - ${shortDate(streakEndDate)}` : "No active streak"}</text>
    </g>

    <g text-anchor="middle">
      <text x="412" y="76" fill="#1683ff" font-size="27" font-weight="700">${longestStreak}</text>
      <text x="412" y="101" fill="#2878d8" font-size="11">Longest Streak</text>
      <text x="412" y="125" fill="#6e9a9a" font-size="10">${longestStartDate ? `${shortDate(longestStartDate)} - ${shortDate(longestEndDate)}` : "No streak recorded"}</text>
    </g>

    <text x="247.5" y="169" fill="#6e7681" font-size="10" text-anchor="middle">Updated ${updatedLabel} · ${timezone}</text>
  </g>
</svg>`;

await writeFile("profile/streak.svg", svg, "utf8");
console.log(`Generated lifetime streak card: current=${currentStreak}, longest=${longestStreak}, total=${total}, account-created=${accountStartLabel}, date=${today} (${timezone})`);
