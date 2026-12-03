const chai = require('chai');
const chaiHttp = require('chai-http');
const bcrypt = require('bcryptjs');
const {randomUUID} = require('node:crypto');
const app = require('../app');
const {db, pgp} = require('../src/db');

chai.use(chaiHttp);
const {expect} = chai;

// Each hint is rendered with class="hint-label", so counting them
// tells us how many hints the quiz page is showing
const countHints = (html) => (html.match(/class="hint-label"/g) || []).length;

describe('Login and logout', () => {
  const user = {
    username: `test_login_${randomUUID()}`,
    password: 'TestPassword123!',
  };
  let agent;

  before(async () => {
    const hash = await bcrypt.hash(user.password, 10);
    await db.none('INSERT INTO users (username, password) VALUES ($1, $2)', [
      user.username,
      hash,
    ]);
  });

  beforeEach(() => {
    agent = chai.request.agent(app);
  });

  afterEach(async () => {
    if (agent) await agent.close();
  });

  after(async () => {
    await db.none('DELETE FROM users WHERE username = $1', [user.username]);
  });

  it('a wrong password does not log the player in', async () => {
    const res = await agent
      .post('/login')
      .send({username: user.username, password: 'not-the-password'})
      .redirects(0);
    expect(res.status).to.be.oneOf([400, 401]);

    // Still logged out: the profile page sends them to the login page
    const profile = await agent.get('/profile').redirects(0);
    expect(profile).to.have.status(302);
    expect(profile).to.redirectTo(/\/login$/);
  });

  it('logging out ends the session', async () => {
    const login = await agent.post('/login').send(user).redirects(0);
    expect(login.status).to.be.oneOf([200, 302]);

    const before = await agent.get('/profile').redirects(0);
    expect(before).to.have.status(200);

    // Change this to agent.post('/logout') if your logout is a POST route
    const logout = await agent.get('/logout').redirects(0);
    expect(logout.status).to.be.oneOf([200, 302]);

    const after = await agent.get('/profile').redirects(0);
    expect(after).to.have.status(302);
    expect(after).to.redirectTo(/\/login$/);
  });
});

describe('Quiz game', () => {
  // A private region with exactly 5 countries, so the tests do not depend
  // on the real API data and cannot clash with it
  const TEST_REGION = `TestRegion_${randomUUID().slice(0, 8)}`;
  const suffix = randomUUID().slice(0, 8);
  let agent;

  async function startQuiz(difficulty) {
    const res = await agent
      .post('/startGame')
      .type('form')
      .send({region: TEST_REGION, difficulty})
      .redirects(0);
    expect(res).to.have.status(302);
    expect(res).to.redirectTo(/\/activeGame$/);
  }

  before(async () => {
    const columns = new pgp.helpers.ColumnSet(
      [
        'c_name',
        'c_capital',
        'c_codes',
        'c_flag',
        'c_region',
        'c_population',
        'c_area',
      ],
      {table: 'countries'}
    );
    const rows = ['A', 'B', 'C', 'D', 'E'].map((letter) => ({
      c_name: `Testland ${letter} ${suffix}`,
      c_capital: `Capital ${letter}`,
      c_codes: `T${letter}1`,
      c_flag: `https://example.com/flag-${letter}.png`,
      c_region: TEST_REGION,
      c_population: 1000000,
      c_area: 50000,
    }));
    await db.none(pgp.helpers.insert(rows, columns));
  });

  beforeEach(() => {
    agent = chai.request.agent(app);
  });

  afterEach(async () => {
    if (agent) await agent.close();
  });

  after(async () => {
    await db.none('DELETE FROM countries WHERE c_region = $1', [TEST_REGION]);
  });

  it('starting a quiz opens question 1 of the chosen region', async () => {
    await startQuiz('easy');

    const res = await agent.get('/activeGame').redirects(0);
    expect(res).to.have.status(200);
    expect(res.text).to.include('Question 1 of 5');
    expect(res.text).to.include(TEST_REGION);
    expect(res.text).to.include('Easy');
  });

  it('difficulty sets how many hints are shown (5, 3 and 2)', async () => {
    const expected = {easy: 5, medium: 3, hard: 2};

    for (const [difficulty, hints] of Object.entries(expected)) {
      const player = chai.request.agent(app);
      const start = await player
        .post('/startGame')
        .type('form')
        .send({region: TEST_REGION, difficulty})
        .redirects(0);
      expect(start).to.have.status(302);

      const res = await player.get('/activeGame').redirects(0);
      expect(res).to.have.status(200);
      expect(countHints(res.text), difficulty).to.equal(hints);
      await player.close();
    }
  });

  it('answering moves to the next question and shows the result', async () => {
    await startQuiz('easy');

    // This is never a correct answer, so the result must be "Not quite"
    const answer = await agent
      .post('/answer')
      .type('form')
      .send({choice: 'definitely-not-a-country'})
      .redirects(0);
    expect(answer).to.have.status(302);
    expect(answer).to.redirectTo(/\/activeGame$/);

    const res = await agent.get('/activeGame').redirects(0);
    expect(res).to.have.status(200);
    expect(res.text).to.include('Question 2 of 5');
    expect(res.text).to.include('Not quite');
  });
});