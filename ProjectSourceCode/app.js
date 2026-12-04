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
app.use((req, res, next) => {
    res.locals.loggedIn = !!req.session.user;
    next();
});
 
//======== TEST ROUTE ==================
app.get('/welcome', (req, res) => {
  res.json({status: 'success', message: 'Welcome!'});
});

//======== GLOBAL VARIABLES ================
let difficulty_level = 1;

//======== LANDING PAGE ==================
app.get('/', (req, res) => res.render('index'));
 
//======== LOGIN ==================
app.get('/login', (req, res) => res.render('login'));
 
app.post('/login', async (req, res) => {
  const {username, password} = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).render('login', {message: 'Invalid Input'});
  }
  try {
    const user = await db.oneOrNone(
      'SELECT username, password FROM users WHERE username = $1 LIMIT 1',
      [username]
    );
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).render('login', {message: 'Invalid Credentials'});
    }
    req.session.user = {username: user.username};
    return res.redirect('/profile');
  } catch (err) {
    console.error(err);
    return res.status(500).json({message: 'Server Error'});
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

//======== Logout ==================
app.get('/logout', (req,res) => {

  req.session.destroy((error) => {
    if (error) {
      return res.status(500).send('Logout Failed');
    }

    res.locals.loggedIn = false;

    res.render('login',  {message: 'Logged out Successfully!'});
  });

});
 
//======== PROFILE ==================
app.get('/profile', async (req, res) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  const username = req.session.user.username;

  try {
    const stats = await db.one(
      `SELECT COUNT(*)::int AS played,
              COALESCE(MAX(score), 0)::int AS best,
              COALESCE(SUM(score), 0)::int AS total
       FROM quiz_results WHERE username = $1`,
      [username]
    );
    const history = await db.any(
      `SELECT username, score FROM quiz_results
       WHERE username = $1 ORDER BY played_at DESC LIMIT 10`,
      [username]
    );

    res.render('profile', {
      loggedIn: true,
      username,
      quizzes_played: {count: stats.played},
      bestscore_points: {score: stats.best},
      total_points: {total: stats.total},
      bestscore_outoftotal: {score: stats.best},
      options: history,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not load your profile.');
  }
});
//======== SELECT REGION ==================
app.get('/select-region', async (req, res) => {
  res.render('select-region');
});

//======== Difficulty ==================
app.get('/difficulty', async (req, res) => {
  res.render('difficulty');
});

//======== LEADERBOARD ==================
app.get('/leaderboard', async (req, res) => {
  try {
    const scores = await db.any(
      `SELECT username, MAX(score)::int AS score
       FROM quiz_results
       GROUP BY username
       ORDER BY score DESC, username
       LIMIT 10`
    );

    res.render('leaderboard', {
      loggedIn: !!req.session.user,
      options: scores,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not load the leaderboard.');
  }
});

//======== QUIZ ROUTES (play, startGame, activeGame, answer, results) ==================
app.use(require('./src/quizRoutes'));

module.exports = app;
