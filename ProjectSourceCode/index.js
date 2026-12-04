const app = require('./app');
const {db, pgp} = require('./src/db');

const port = process.env.PORT || 3000;

// Columns of the countries table that we fill from the API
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

//======== API CALLS ==================
// Fetch every page from the API first, and only return once we have all of it
async function fetchAllCountries() {
  const all = [];
  const limit = 100;
  let offset = 0;

  while (true) {
    const url = `https://api.restcountries.com/countries/v5?limit=${limit}&offset=${offset}&response_fields=names.common,capitals,codes.alpha_3,flag.url_png,region,population,area.kilometers`;
    const response = await fetch(url, {
      headers: {Authorization: `Bearer ${process.env.API_KEY}`},
    });

    console.log('API status:', response.status);

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const data = await response.json();
    const countries = data.data?.objects ?? [];

    for (const country of countries) {
      all.push({
        c_name: country.names?.common ?? null,
        c_capital: country.capitals?.[0]?.name ?? null,
        c_codes: country.codes?.alpha_3 ?? null,
        c_flag: country.flag?.url_png ?? null,
        c_region: country.region ?? null,
        c_population: country.population ?? null,
        c_area: country.area?.kilometers ?? null,
      });
    }

    if (countries.length < limit) {
      break;
    }
    offset += limit;
  }

  // Skip any entry that has no name
  return all.filter((c) => c.c_name);
}

//======== API TO DATABASE ==================
async function apiToDatabase() {
  // Skip the API entirely if countries are already stored
  const {count} = await db.one('SELECT COUNT(*)::int AS count FROM countries');
  if (count > 0) {
    console.log(`Countries already stored (${count}), skipping API call`);
    return;
  }

  console.log('Fetching countries from the API...');
  const rows = await fetchAllCountries();

  if (rows.length === 0) {
    console.log('API returned no countries, nothing to store');
    return;
  }

  // One INSERT for every row. It succeeds or fails as a whole, so you
  // never end up with half the countries stored.
  await db.none(pgp.helpers.insert(rows, columns));
  console.log(`Stored ${rows.length} countries`);
}
async function ensureTables() {
  await db.none(`
    CREATE TABLE IF NOT EXISTS quiz_results (
      result_id SERIAL PRIMARY KEY,
      username VARCHAR(50) NOT NULL,
      score INT NOT NULL,
      total INT NOT NULL,
      region VARCHAR(50) NOT NULL,
      difficulty VARCHAR(10) NOT NULL,
      played_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(100) UNIQUE;
  `);
}
//======== START SERVER ==================
async function startServer() {
  try {
    await ensureTables();
  } catch (error) {
    console.error('Could not create tables:', error.message);
  }

  try {
    await apiToDatabase();
  } catch (error) {
    // The site should still start even if the API or database seed fails
    console.error('Seeding error:', error.message);
  }

  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

startServer();