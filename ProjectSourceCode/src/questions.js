const {db} = require('./db');

const ALL = 'all';
const QUESTIONS_PER_GAME = 10;

const DIFFICULTIES = [
  {key: 'easy', label: 'Easy', hints: 5},
  {key: 'medium', label: 'Medium', hints: 3},
  {key: 'hard', label: 'Hard', hints: 2},
];

function shuffle(list) {
  return list
    .map((item) => ({item, sort: Math.random()}))
    .sort((a, b) => a.sort - b.sort)
    .map(({item}) => item);
}

const formatNumber = (n) => Number(n).toLocaleString('en-US');

// Regions that exist in the table (Africa, Americas, ...)
async function getRegions() {
  const rows = await db.any(
    'SELECT DISTINCT c_region FROM countries WHERE c_region IS NOT NULL ORDER BY c_region'
  );
  return rows.map((r) => r.c_region);
}

// Build every hint we have data for, then keep a random few
function pickHints(c, count, includeRegion) {
  const letters = [...c.c_name].filter((ch) => /\p{L}/u.test(ch)).length;

  const candidates = [
    {label: 'First letter', text: `The name starts with ${c.c_name[0].toUpperCase()}`},
    {label: 'Name length', text: `The name has ${letters} letters`},
  ];
  if (c.c_flag) candidates.push({label: 'Flag', image: c.c_flag});
  if (c.c_capital) candidates.push({label: 'Capital', text: c.c_capital});
  if (c.c_codes) candidates.push({label: 'Country code', text: c.c_codes});
  if (Number(c.c_population) > 0) {
    candidates.push({
      label: 'Population',
      text: `About ${formatNumber(c.c_population)} people`,
    });
  }
  if (Number(c.c_area) > 0) {
    candidates.push({
      label: 'Area',
      text: `About ${formatNumber(Math.round(c.c_area))} km²`,
    });
  }
  if (includeRegion && c.c_region) {
    candidates.push({label: 'Region', text: c.c_region});
  }

  return shuffle(candidates).slice(0, count);
}

// Build a whole quiz up front: up to 10 countries from the chosen region
async function buildQuiz(region, difficultyKey) {
  const difficulty = DIFFICULTIES.find((d) => d.key === difficultyKey);

  const targets = await db.any(
    `SELECT * FROM countries
     WHERE ($1 = 'all' OR c_region = $1)
     ORDER BY RANDOM() LIMIT $2`,
    [region, QUESTIONS_PER_GAME]
  );

  const questions = [];
  for (const c of targets) {
    // Wrong answers come from the same region, so they stay believable
    const wrong = await db.any(
      `SELECT c_name FROM countries
       WHERE c_name <> $1 AND ($2 = 'all' OR c_region = $2)
       ORDER BY RANDOM() LIMIT 3`,
      [c.c_name, region]
    );

    questions.push({
      answer: c.c_name,
      options: shuffle([c.c_name, ...wrong.map((w) => w.c_name)]),
      hints: pickHints(c, difficulty.hints, region === ALL),
    });
  }
  return questions;
}

module.exports = {ALL, DIFFICULTIES, getRegions, buildQuiz};