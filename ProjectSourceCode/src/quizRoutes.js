const express = require('express');
const {db} = require('./db');
const { saveScore } = require('./leaderboardRoutes.js');
const {ALL, DIFFICULTIES, getRegions, buildQuiz} = require('./questions');

const router = express.Router();

const regionLabel = (region) => (region === ALL ? 'All regions' : region);
const difficultyLabel = (key) =>
  DIFFICULTIES.find((d) => d.key === key)?.label ?? key;

async function showSetup(res, status, error) {
  const regions = await getRegions();
  res.status(status).render('play', {regions, difficulties: DIFFICULTIES, error});
}

//======== CHOOSE REGION + DIFFICULTY ==================
router.get('/play', async (req, res) => {
  try {
    await showSetup(res, 200);
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not load the game setup.');
  }
});

//======== START A QUIZ ==================
router.post('/startGame', async (req, res) => {
  try {
    const {region, difficulty} = req.body;
    const regions = await getRegions();
    const validRegion = region === ALL || regions.includes(region);
    const validDifficulty = DIFFICULTIES.some((d) => d.key === difficulty);

    if (!validRegion || !validDifficulty) {
      return await showSetup(res, 400, 'Please choose a region and a difficulty.');
    }

    const questions = await buildQuiz(region, difficulty);
    if (questions.length === 0) {
      return await showSetup(res, 400, 'No countries found for that region.');
    }

    req.session.quiz = {region, difficulty, questions, index: 0, score: 0};
    delete req.session.lastResult;
    res.redirect('/activeGame');
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not start the game.');
  }
});

//======== CURRENT QUESTION ==================
router.get('/activeGame', (req, res) => {
  const quiz = req.session.quiz;
  if (!quiz) return res.redirect('/play');
  if (quiz.index >= quiz.questions.length) return res.redirect('/results');

  const q = quiz.questions[quiz.index];
  const result = req.session.lastResult;
  delete req.session.lastResult; // show the result message only once

  res.render('activeGame', {
    number: quiz.index + 1,
    total: quiz.questions.length,
    regionLabel: regionLabel(quiz.region),
    difficultyLabel: difficultyLabel(quiz.difficulty),
    hints: q.hints,
    options: q.options,
    score: quiz.score,
    result,
  });
});

//======== CHECK AN ANSWER ==================
router.post('/answer', async (req, res) => {
  const quiz = req.session.quiz;
  if (!quiz || quiz.index >= quiz.questions.length) return res.redirect('/play');

  const q = quiz.questions[quiz.index];
  if (req.body.choice === q.answer) {
    quiz.score += 1;
    req.session.lastResult = 'Correct!';
  } else {
    req.session.lastResult = `Not quite. The answer was ${q.answer}.`;
  }

  quiz.index += 1;
  const finished = quiz.index >= quiz.questions.length;

  // Save once, and only for logged-in players
  if (finished && !quiz.saved && req.session.user) {
    try {
      await db.none(
        `INSERT INTO quiz_results (username, score, total, region, difficulty)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          req.session.user.username,
          quiz.score,
          quiz.questions.length,
          quiz.region,
          quiz.difficulty,
        ]
      );
      quiz.saved = true;
    } catch (err) {
      console.error('Could not save quiz result:', err);
    }
  }

  res.redirect(finished ? '/results' : '/activeGame');
});

//======== FINAL SCORE ==================
router.get('/results', async (req, res) => {
  const quiz = req.session.quiz;
  if (!quiz) return res.redirect('/play');

  const result = req.session.lastResult;
  delete req.session.lastResult;

  res.render('results', {
    score: quiz.score,
    total: quiz.questions.length,
    regionLabel: regionLabel(quiz.region),
    difficultyLabel: difficultyLabel(quiz.difficulty),
    result,
  });

  if (req.session.user) {
    await saveScore(req.session.user.username, quiz.score);
  }

});

module.exports = router;