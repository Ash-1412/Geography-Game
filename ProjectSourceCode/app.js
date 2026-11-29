const express = require('express'); // To build an application server or API
const app = express();
const path = require('path');
const bodyParser = require('body-parser');
const session = require('express-session'); // To set the session object. To store or access session data, use the `req.session`, which is (generally) serialized as JSON by the store.
const bcrypt = require('bcryptjs'); //  To hash passwords
const axios = require('axios');
const hbs = require('hbs');
const {db} = require('./src/db'); // Shared database module
const validateRegistration = require('./src/validateRegistration');
 
//======== VIEW ENGINE + PARTIALS ==================
app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'src', 'views'));
hbs.registerPartials(path.join(__dirname, 'src', 'views', 'partials'));
 
//======== MIDDLEWARE ==================
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({extended: true}));
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    saveUninitialized: false,
    resave: false,
  })
);
app.use('/resources', express.static(path.join(__dirname, 'src', 'resources')));
 
//======== TEST ROUTE ==================
app.get('/welcome', (req, res) => {
  res.json({status: 'success', message: 'Welcome!'});
});

//======== LANDING PAGE ==================
app.get('/', (req, res) => res.render('index'));
 
//======== LOGIN ==================
app.get('/login', (req, res) => res.render('login'));
 
app.post('/login', async (req, res) => {
  const {username, password} = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({message: 'Invalid input'});
  }
  try {
    const user = await db.oneOrNone(
      'SELECT username, password FROM users WHERE username = $1 LIMIT 1',
      [username]
    );
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({message: 'Invalid credentials'});
    }
    req.session.user = {username: user.username};
    return res.status(200).json({message: 'Login successful'});
  } catch (err) {
    console.error(err);
    return res.status(500).json({message: 'Server error'});
  }
});
 
//======== REGISTER ==================
app.get('/register', (req, res) => res.render('register'));

app.post('/register', async (req, res) => {
  const {username, email} = req.body;

  if (!validateRegistration(req.body)) {
    return res.status(400).render('register', {
      error: 'Please check your details and try again.',
      username,
      email,
    });
  }

  const confirm = req.body['confirm-password'];
  if (confirm !== undefined && confirm !== req.body.password) {
    return res.status(400).render('register', {
      error: 'Passwords do not match.',
      username,
      email,
    });
  }

  try {
    const hash = await bcrypt.hash(req.body.password, 10);
    await db.none(
      'INSERT INTO users (username, email, password) VALUES ($1, $2, $3)',
      [username, email, hash]
    );
    return res.redirect('/login');
  } catch (err) {
    if (err.code === '23505') {
      // Postgres "unique violation": username (or email) already exists
      return res.status(409).render('register', {
        error: 'That username or email is already taken.',
        username,
        email,
      });
    }
    console.error(err);
    return res.status(500).render('register', {
      error: 'Something went wrong. Please try again.',
      username,
      email,
    });
  }
});
 
//======== PROFILE ==================
app.get('/profile', (req, res) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  res.render('profile', {username: req.session.user.username});
});
 
//======== Difficulty ==================
app.get('/difficulty', async (req, res) => {

  res.render('difficulty');

});

//======== ACTIVE GAME ==================
app.get('/activeGame', async (req, res) => {
  try {
    const q = await makeCapitalQuestion();
    req.session.answer = q.answer;        // kept on the server, not in the page

    const result = req.session.lastResult;
    delete req.session.lastResult;        // show the result message once

    res.render('activeGame', {
      question: q.question,
      options: q.options,
      score: req.session.score || 0,
      result,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not load a question.');
  }
});

//======== QUESTION BUILDER ==================
function shuffle(list) {
  return list
    .map((item) => ({item, sort: Math.random()}))
    .sort((a, b) => a.sort - b.sort)
    .map(({item}) => item);
}

async function makeCapitalQuestion() {
  // One random country as the right answer
  const correct = await db.one(
    `SELECT c_name, c_capital FROM countries
     WHERE c_capital IS NOT NULL
     ORDER BY RANDOM() LIMIT 1`
  );

  // Three random wrong capitals
  const wrong = await db.any(
    `SELECT c_capital FROM (
       SELECT DISTINCT c_capital FROM countries
       WHERE c_capital IS NOT NULL AND c_capital <> $1
     ) t
     ORDER BY RANDOM() LIMIT 3`,
    [correct.c_capital]
  );

  return {
    question: `What is the capital of ${correct.c_name}?`,
    answer: correct.c_capital,
    options: shuffle([correct.c_capital, ...wrong.map((w) => w.c_capital)]),
  };
}

app.post('/answer', (req, res) => {
  const correct = req.session.answer;
  const isCorrect = req.body.choice === correct;

  if (isCorrect) {
    req.session.score = (req.session.score || 0) + 1;
    req.session.lastResult = 'Correct!';
  } else {
    req.session.lastResult = `Not quite. The answer was ${correct}.`;
  }
  res.redirect('/activeGame');
});

module.exports = app;
