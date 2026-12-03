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
  const scores = await db.any(`
        SELECT username, score
        FROM leaderboard
        WHERE username = $1 
        ORDER BY score::INT DESC
        LIMIT 5
    `, [req.session.user.username]);
  
  const quizzes = await db.oneOrNone(`
        SELECT COUNT(*) AS count
        FROM leaderboard
        WHERE username = $1 
    `, [req.session.user.username]);
  
  const highestScore = await db.oneOrNone(`
        SELECT score
        FROM leaderboard
        WHERE username = $1 
        ORDER BY score::INT DESC
        LIMIT 1
    `, [req.session.user.username]);

  const personalBest = await db.oneOrNone(`
        SELECT score
        FROM leaderboard
        WHERE username = $1 
        ORDER BY score::INT DESC
        LIMIT 1
    `, [req.session.user.username]);

  const totalPoints = await db.oneOrNone(`
        SELECT SUM(score::INT) AS total
        FROM leaderboard
        WHERE username = $1 
    `, [req.session.user.username]);

  res.render('profile', {
    username: req.session.user.username,
    options: scores,
    quizzes_played: quizzes,
    bestscore_points: highestScore,
    total_points: totalPoints,
    bestscore_outoftotal: personalBest
  });
  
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
    const scores = await db.any(`
        SELECT username, score
        FROM leaderboard
        ORDER BY score::INT DESC
        LIMIT 10
    `);

    res.render('leaderboard', {
        options: scores
    });
});

//======== QUIZ ROUTES (play, startGame, activeGame, answer, results) ==================
app.use(require('./src/quizRoutes'));

module.exports = app;
