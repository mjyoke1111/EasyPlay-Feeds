/**
 * Self-reliant easyPLAY brand collections generator (100% keyless via Cinemeta +
 * TMDB Stremio meta fallback, or full TMDB discover when TMDB_KEY is provided).
 * Builds feeds/collections.json + feeds/brands/<brand>/<movie|series>-<n>.json from feeds/brands.json.
 *
 * Usage:
 *   node scripts/feeds/brands.mjs [out.json] [dir]
 *   TMDB_KEY=... node scripts/feeds/brands.mjs [out.json] [dir]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/w342';
const CINEMETA = 'https://v3-cinemeta.strem.io';
const TMDB_ADDON = 'https://tmdb.elfhosted.com';
const PER_FILE = 100;
const key = process.env.TMDB_KEY || '';
const CURRENT_YEAR = new Date().getUTCFullYear();

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP = 1000 / 35;
let nextSlot = 0;
async function slot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + GAP;
  if (at > now) await wait(at - now);
}

/** Reject fan films, parodies, commercials, stage readings, making-of specials, and untitled stubs. */
export const POLLUTION_NAME_RE =
  /\b(fan[\s-]?film|fan[\s-]?made|parody|abridged|plush|commercial|untitled|behind the scenes|making of|sing-along|live on stage|staged reading|on the set|serving up|symphonique|world premiere|analyse et|commentaires|honest trailers|pitch meeting|cinema sins|anime)\b/i;

const POLLUTION_DESC_RE =
  /\b(fan[\s-]?film|fan[\s-]?made|unofficial fan|parody of|abridged series|staged reading)\b/i;

/** Map Cinemeta/IMDb genre names (lowercased) to TMDB numeric genre IDs used in feeds/brands.json. */
const GENRE_NAME_TO_ID = {
  action: '28',
  adventure: '12',
  'action & adventure': '10759',
  animation: '16',
  comedy: '35',
  crime: '80',
  documentary: '99',
  drama: '18',
  family: '10751',
  fantasy: '14',
  history: '36',
  horror: '27',
  kids: '10762',
  music: '10402',
  musical: '10402',
  mystery: '9648',
  romance: '10749',
  'sci-fi': '878',
  'science fiction': '878',
  'sci-fi & fantasy': '10765',
  thriller: '53',
  war: '10752',
  western: '37'
};

/**
 * Curated keyless seeds per brand. Every entry specifies exact expected type, title,
 * release year, optional aliases, and studio/network/MCU metadata so search results are
 * strictly verified against full Cinemeta/TMDB metadata with zero off-brand pollution.
 */
const s = (type, title, year, extra = {}) => ({ type, title, year, ...extra });

const KEYLESS_SEEDS = {
  disney: [
    // Animated classics (<= 1999, Animation)
    s('movie', 'Snow White and the Seven Dwarfs', 1937),
    s('movie', 'Pinocchio', 1940),
    s('movie', 'Fantasia', 1940),
    s('movie', 'Bambi', 1942),
    s('movie', 'Cinderella', 1950),
    s('movie', 'Sleeping Beauty', 1959),
    s('movie', 'The Jungle Book', 1967),
    s('movie', 'The Little Mermaid', 1989),
    s('movie', 'Beauty and the Beast', 1991),
    s('movie', 'Aladdin', 1992),
    s('movie', 'The Lion King', 1994),
    s('movie', 'Pocahontas', 1995),
    s('movie', 'The Hunchback of Notre Dame', 1996),
    s('movie', 'Hercules', 1997),
    s('movie', 'Mulan', 1998),
    s('movie', 'Tarzan', 1999),
    // Modern Disney Animation
    s('movie', 'Lilo & Stitch', 2002),
    s('movie', 'Tangled', 2010),
    s('movie', 'Wreck-It Ralph', 2012),
    s('movie', 'Frozen', 2013),
    s('movie', 'Big Hero 6', 2014),
    s('movie', 'Zootopia', 2016),
    s('movie', 'Moana', 2016),
    s('movie', 'Frozen II', 2019),
    s('movie', 'Encanto', 2021),
    s('movie', 'Moana 2', 2024),
    s('movie', 'Zootopia 2', 2025),
    // Live Action (without_genres: 16,99)
    s('movie', 'Pirates of the Caribbean: The Curse of the Black Pearl', 2003),
    s('movie', 'National Treasure', 2004),
    s('movie', "Pirates of the Caribbean: Dead Man's Chest", 2006),
    s('movie', "Pirates of the Caribbean: At World's End", 2007),
    s('movie', 'Tron: Legacy', 2010, { aliases: ['TRON: Legacy'] }),
    s('movie', 'Pirates of the Caribbean: On Stranger Tides', 2011),
    s('movie', 'Maleficent', 2014),
    s('movie', 'Cinderella', 2015),
    s('movie', 'The Jungle Book', 2016),
    s('movie', 'Beauty and the Beast', 2017),
    s('movie', 'Aladdin', 2019),
    s('movie', 'Mulan', 2020),
    s('movie', 'Cruella', 2021),
    s('movie', 'Jungle Cruise', 2021),
    s('movie', 'The Little Mermaid', 2023),
    // Disney+ Originals (network 2739)
    s('series', 'High School Musical: The Musical: The Series', 2019, { networks: ['2739'] }),
    s('series', 'Monsters at Work', 2021, { networks: ['2739'] }),
    s('series', 'The Mysterious Benedict Society', 2021, { networks: ['2739'] }),
    s('series', 'The Mighty Ducks: Game Changers', 2021, { networks: ['2739'] }),
    s('series', 'The Santa Clauses', 2022, { networks: ['2739'] }),
    s('series', 'Percy Jackson and the Olympians', 2023, { networks: ['2739'] }),
    s('series', 'American Born Chinese', 2023, { networks: ['2739'] }),
    s('series', 'Goosebumps', 2023, { networks: ['2739'] }),
    // Disney Channel (network 54)
    s('series', 'Kim Possible', 2002, { networks: ['54'] }),
    s('series', "That's So Raven", 2003, { networks: ['54'] }),
    s('series', 'The Suite Life of Zack & Cody', 2005, { networks: ['54'] }),
    s('series', 'Hannah Montana', 2006, { networks: ['54'] }),
    s('series', 'Phineas and Ferb', 2007, { networks: ['54'] }),
    s('series', 'Wizards of Waverly Place', 2007, { networks: ['54'] }),
    s('series', 'Gravity Falls', 2012, { networks: ['54'] }),
    s('series', 'DuckTales', 2017, { networks: ['54'] }),
    s('series', 'Amphibia', 2019, { networks: ['54'] }),
    s('series', 'The Owl House', 2020, { networks: ['54'] })
  ],
  pixar: [
    s('movie', 'Toy Story', 1995),
    s('movie', "A Bug's Life", 1998),
    s('movie', 'Toy Story 2', 1999),
    s('movie', 'Monsters, Inc.', 2001),
    s('movie', 'Finding Nemo', 2003),
    s('movie', 'The Incredibles', 2004),
    s('movie', 'Cars', 2006),
    s('movie', 'Ratatouille', 2007),
    s('movie', 'WALL·E', 2008, { aliases: ['WALL-E'] }),
    s('movie', 'Up', 2009),
    s('movie', 'Toy Story 3', 2010),
    s('movie', 'Cars 2', 2011),
    s('movie', 'Brave', 2012),
    s('movie', 'Monsters University', 2013),
    s('movie', 'Inside Out', 2015),
    s('movie', 'The Good Dinosaur', 2015),
    s('movie', 'Finding Dory', 2016),
    s('movie', 'Cars 3', 2017),
    s('movie', 'Coco', 2017),
    s('movie', 'Incredibles 2', 2018),
    s('movie', 'Toy Story 4', 2019),
    s('movie', 'Onward', 2020),
    s('movie', 'Soul', 2020),
    s('movie', 'Luca', 2021),
    s('movie', 'Turning Red', 2022),
    s('movie', 'Lightyear', 2022),
    s('movie', 'Elemental', 2023),
    s('movie', 'Inside Out 2', 2024),
    s('movie', 'Elio', 2025),
    // Pixar Shorts (runtime <= 40 min, Animation)
    s('movie', 'Luxo Jr.', 1986, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Tin Toy', 1988, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', "Geri's Game", 1997, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'For the Birds', 2000, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', "Boundin'", 2003, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Lifted', 2006, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Presto', 2008, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Partly Cloudy', 2009, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Day & Night', 2010, { short: true, mustGenre: '16', maxRuntime: 40, imdb: 'tt1620446' }),
    s('movie', 'La Luna', 2011, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Lava', 2014, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Piper', 2016, { short: true, mustGenre: '16', maxRuntime: 40, imdb: 'tt5613056' }),
    s('movie', 'Bao', 2018, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Kitbull', 2019, { short: true, mustGenre: '16', maxRuntime: 40 }),
    s('movie', 'Burrow', 2020, { short: true, mustGenre: '16', maxRuntime: 40, imdb: 'tt13167288' })
  ],
  marvel: [
    // MCU Infinity Saga (keyword 180547, <= 2019)
    s('movie', 'Iron Man', 2008, { keywords: ['180547'] }),
    s('movie', 'The Incredible Hulk', 2008, { keywords: ['180547'] }),
    s('movie', 'Iron Man 2', 2010, { keywords: ['180547'] }),
    s('movie', 'Thor', 2011, { keywords: ['180547'] }),
    s('movie', 'Captain America: The First Avenger', 2011, { keywords: ['180547'] }),
    s('movie', 'The Avengers', 2012, { keywords: ['180547'] }),
    s('movie', 'Iron Man 3', 2013, { keywords: ['180547'] }),
    s('movie', 'Captain America: The Winter Soldier', 2014, { keywords: ['180547'] }),
    s('movie', 'Guardians of the Galaxy', 2014, { keywords: ['180547'] }),
    s('movie', 'Avengers: Age of Ultron', 2015, { keywords: ['180547'] }),
    s('movie', 'Ant-Man', 2015, { keywords: ['180547'] }),
    s('movie', 'Captain America: Civil War', 2016, { keywords: ['180547'] }),
    s('movie', 'Doctor Strange', 2016, { keywords: ['180547'] }),
    s('movie', 'Guardians of the Galaxy Vol. 2', 2017, { keywords: ['180547'] }),
    s('movie', 'Spider-Man: Homecoming', 2017, { keywords: ['180547'] }),
    s('movie', 'Thor: Ragnarok', 2017, { keywords: ['180547'] }),
    s('movie', 'Black Panther', 2018, { keywords: ['180547'] }),
    s('movie', 'Avengers: Infinity War', 2018, { keywords: ['180547'] }),
    s('movie', 'Captain Marvel', 2019, { keywords: ['180547'] }),
    s('movie', 'Avengers: Endgame', 2019, { keywords: ['180547'] }),
    s('movie', 'Spider-Man: Far From Home', 2019, { keywords: ['180547'] }),
    // MCU Multiverse Saga (keyword 180547, >= 2021)
    s('movie', 'Black Widow', 2021, { keywords: ['180547'] }),
    s('movie', 'Shang-Chi and the Legend of the Ten Rings', 2021, { keywords: ['180547'] }),
    s('movie', 'Spider-Man: No Way Home', 2021, { keywords: ['180547'] }),
    s('movie', 'Doctor Strange in the Multiverse of Madness', 2022, { keywords: ['180547'] }),
    s('movie', 'Thor: Love and Thunder', 2022, { keywords: ['180547'] }),
    s('movie', 'Black Panther: Wakanda Forever', 2022, { keywords: ['180547'] }),
    s('movie', 'Guardians of the Galaxy Vol. 3', 2023, { keywords: ['180547'] }),
    s('movie', 'Deadpool & Wolverine', 2024, { keywords: ['180547'] }),
    s('movie', 'Captain America: Brave New World', 2025, { keywords: ['180547'] }),
    s('movie', 'Thunderbolts*', 2025, { aliases: ['Thunderbolts'], keywords: ['180547'] }),
    s('movie', 'The Fantastic Four: First Steps', 2025, { keywords: ['180547'] }),
    // MCU Series
    s('series', 'WandaVision', 2021, { keywords: ['180547'] }),
    s('series', 'The Falcon and the Winter Soldier', 2021, { keywords: ['180547'] }),
    s('series', 'Loki', 2021, { keywords: ['180547'] }),
    s('series', 'Hawkeye', 2021, { keywords: ['180547'] }),
    s('series', 'Moon Knight', 2022, { keywords: ['180547'] }),
    s('series', 'Agatha All Along', 2024, { keywords: ['180547'] }),
    s('series', 'Daredevil: Born Again', 2025, { keywords: ['180547'] }),
    // Non-MCU Marvel (X-Men / Spider-Man franchises)
    s('movie', 'X-Men', 2000),
    s('movie', 'Spider-Man', 2002),
    s('movie', 'X2', 2003, { aliases: ['X2: X-Men United'] }),
    s('movie', 'Spider-Man 2', 2004),
    s('movie', 'X-Men: First Class', 2011),
    s('movie', 'X-Men: Days of Future Past', 2014),
    s('movie', 'Deadpool', 2016),
    s('movie', 'Logan', 2017),
    s('movie', 'Deadpool 2', 2018),
    s('movie', 'Venom', 2018),
    s('series', "X-Men '97", 2024)
  ],
  starwars: [
    s('movie', 'Star Wars: Episode IV - A New Hope', 1977, { aliases: ['Star Wars', 'A New Hope'] }),
    s('movie', 'Star Wars: Episode V - The Empire Strikes Back', 1980, { aliases: ['The Empire Strikes Back'] }),
    s('movie', 'Star Wars: Episode VI - Return of the Jedi', 1983, { aliases: ['Return of the Jedi'] }),
    s('movie', 'Star Wars: Episode I - The Phantom Menace', 1999, { aliases: ['The Phantom Menace'] }),
    s('movie', 'Star Wars: Episode II - Attack of the Clones', 2002, { aliases: ['Attack of the Clones'] }),
    s('movie', 'Star Wars: Episode III - Revenge of the Sith', 2005, { aliases: ['Revenge of the Sith'] }),
    s('movie', 'Star Wars: Episode VII - The Force Awakens', 2015, { aliases: ['Star Wars: The Force Awakens'] }),
    s('movie', 'Rogue One: A Star Wars Story', 2016, { aliases: ['Rogue One'] }),
    s('movie', 'Star Wars: Episode VIII - The Last Jedi', 2017, { aliases: ['Star Wars: The Last Jedi'] }),
    s('movie', 'Solo: A Star Wars Story', 2018, { aliases: ['Solo'] }),
    s('movie', 'Star Wars: Episode IX - The Rise of Skywalker', 2019, { aliases: ['Star Wars: The Rise of Skywalker'] }),
    s('movie', 'The Lego Star Wars Holiday Special', 2020, { aliases: ['LEGO Star Wars Holiday Special'] }),
    s('movie', 'LEGO Star Wars Terrifying Tales', 2021, { aliases: ['Lego Star Wars Terrifying Tales'] }),
    s('movie', 'LEGO Star Wars Summer Vacation', 2022, { aliases: ['Lego Star Wars Summer Vacation'] }),
    s('series', 'Star Wars: The Clone Wars', 2008),
    s('series', 'Star Wars Rebels', 2014),
    s('series', 'The Mandalorian', 2019),
    s('series', 'Star Wars: The Bad Batch', 2021),
    s('series', 'The Book of Boba Fett', 2021),
    s('series', 'Obi-Wan Kenobi', 2022),
    s('series', 'Andor', 2022),
    s('series', 'Ahsoka', 2023),
    s('series', 'LEGO Star Wars: Rebuild the Galaxy', 2024, { aliases: ['Lego Star Wars: Rebuild the Galaxy'] }),
    s('series', 'Star Wars: Skeleton Crew', 2024, { aliases: ['Skeleton Crew'] })
  ],
  natgeo: [
    s('movie', 'Before the Flood', 2016, { mustGenre: '99' }),
    s('movie', 'Jane', 2017, { mustGenre: '99' }),
    s('movie', 'Free Solo', 2018, { mustGenre: '99' }),
    s('movie', 'Science Fair', 2018, { mustGenre: '99' }),
    s('movie', 'The Rescue', 2021, { mustGenre: '99' }),
    s('movie', 'Becoming Cousteau', 2021, { mustGenre: '99' }),
    s('movie', 'The First Wave', 2021, { mustGenre: '99' }),
    s('movie', 'Fire of Love', 2022, { mustGenre: '99' }),
    s('movie', 'The Territory', 2022, { mustGenre: '99' }),
    s('movie', "Bobi Wine: The People's President", 2022, { mustGenre: '99' }),
    s('movie', 'Wild Life', 2023, { mustGenre: '99' }),
    s('movie', 'Sugarcane', 2024, { mustGenre: '99' }),
    s('movie', 'Endurance', 2024, { mustGenre: '99' }),
    s('series', 'Mayday', 2003, { aliases: ['Air Crash Investigation', 'Air Disasters'] }),
    s('series', 'Brain Games', 2011),
    s('series', 'Life Below Zero', 2013),
    s('series', 'Cosmos: A Spacetime Odyssey', 2014, { aliases: ['Cosmos'] }),
    s('series', 'Mars', 2016),
    s('series', 'Genius', 2017),
    s('series', 'One Strange Rock', 2018),
    s('series', 'Hostile Planet', 2019),
    s('series', 'Cosmos: Possible Worlds', 2020),
    s('series', 'Secrets of the Whales', 2021),
    s('series', 'Welcome to Earth', 2021)
  ],
  nickelodeon: [
    s('series', 'Rugrats', 1991),
    s('series', 'Hey Arnold!', 1996),
    s('series', 'SpongeBob SquarePants', 1999),
    s('series', 'The Fairly OddParents', 2001),
    s('series', 'Invader Zim', 2001),
    s('series', 'Drake & Josh', 2004),
    s('series', 'Danny Phantom', 2004),
    s('series', "Ned's Declassified School Survival Guide", 2004),
    s('series', 'Avatar: The Last Airbender', 2005),
    s('series', 'Zoey 101', 2005),
    s('series', 'iCarly', 2007),
    s('series', 'Big Time Rush', 2009),
    s('series', 'Victorious', 2010),
    s('series', 'The Legend of Korra', 2012),
    s('series', 'Teenage Mutant Ninja Turtles', 2012),
    s('series', 'The Loud House', 2016),
    s('movie', 'Good Burger', 1997),
    s('movie', 'The Rugrats Movie', 1998),
    s('movie', 'Jimmy Neutron: Boy Genius', 2001),
    s('movie', 'The SpongeBob SquarePants Movie', 2004),
    s('movie', 'Rango', 2011),
    s('movie', 'The SpongeBob Movie: Sponge Out of Water', 2015),
    s('movie', 'The SpongeBob Movie: Sponge on the Run', 2020),
    s('movie', 'PAW Patrol: The Movie', 2021),
    s('movie', 'Teenage Mutant Ninja Turtles: Mutant Mayhem', 2023)
  ],
  cartoonnetwork: [
    s('series', "Dexter's Laboratory", 1996),
    s('series', 'Johnny Bravo', 1997),
    s('series', 'The Powerpuff Girls', 1998),
    s('series', 'Ed, Edd n Eddy', 1999),
    s('series', 'Courage the Cowardly Dog', 1999),
    s('series', 'Samurai Jack', 2001),
    s('series', 'The Grim Adventures of Billy & Mandy', 2001),
    s('series', 'Codename: Kids Next Door', 2002),
    s('series', 'Teen Titans', 2003),
    s('series', "Foster's Home for Imaginary Friends", 2004),
    s('series', 'Ben 10', 2005),
    s('series', 'Adventure Time', 2010),
    s('series', 'Regular Show', 2010),
    s('series', 'Young Justice', 2010),
    s('series', 'The Amazing World of Gumball', 2011),
    s('series', 'Steven Universe', 2013),
    s('series', 'Over the Garden Wall', 2014),
    s('series', 'We Bare Bears', 2015),
    s('series', 'Infinity Train', 2019),
    s('series', 'Primal', 2019, { aliases: ['Genndy Tartakovsky\'s Primal'] })
  ],
  dreamworks: [
    s('movie', 'The Prince of Egypt', 1998),
    s('movie', 'The Road to El Dorado', 2000),
    s('movie', 'Shrek', 2001),
    s('movie', 'Spirit: Stallion of the Cimarron', 2002),
    s('movie', 'Shrek 2', 2004),
    s('movie', 'Madagascar', 2005),
    s('movie', 'Wallace & Gromit: The Curse of the Were-Rabbit', 2005),
    s('movie', 'Over the Hedge', 2006),
    s('movie', 'Shrek the Third', 2007),
    s('movie', 'Kung Fu Panda', 2008),
    s('movie', 'Madagascar: Escape 2 Africa', 2008),
    s('movie', 'How to Train Your Dragon', 2010),
    s('movie', 'Shrek Forever After', 2010),
    s('movie', 'Megamind', 2010),
    s('movie', 'Kung Fu Panda 2', 2011),
    s('movie', 'Puss in Boots', 2011),
    s('movie', "Madagascar 3: Europe's Most Wanted", 2012),
    s('movie', 'Rise of the Guardians', 2012),
    s('movie', 'The Croods', 2013),
    s('movie', 'How to Train Your Dragon 2', 2014),
    s('movie', 'Penguins of Madagascar', 2014),
    s('movie', 'Kung Fu Panda 3', 2016),
    s('movie', 'Trolls', 2016),
    s('movie', 'The Boss Baby', 2017),
    s('movie', 'How to Train Your Dragon: The Hidden World', 2019),
    s('movie', 'The Bad Guys', 2022),
    s('movie', 'Puss in Boots: The Last Wish', 2022),
    s('movie', 'Kung Fu Panda 4', 2024),
    s('movie', 'The Wild Robot', 2024)
  ],
  illumination: [
    s('movie', 'Despicable Me', 2010),
    s('movie', 'Hop', 2011),
    s('movie', 'The Lorax', 2012, { aliases: ["Dr. Seuss' The Lorax"] }),
    s('movie', 'Despicable Me 2', 2013),
    s('movie', 'Minions', 2015),
    s('movie', 'The Secret Life of Pets', 2016),
    s('movie', 'Sing', 2016),
    s('movie', 'Despicable Me 3', 2017),
    s('movie', 'The Grinch', 2018, { aliases: ["Dr. Seuss' The Grinch"] }),
    s('movie', 'The Secret Life of Pets 2', 2019),
    s('movie', 'Sing 2', 2021),
    s('movie', 'Minions: The Rise of Gru', 2022),
    s('movie', 'The Super Mario Bros. Movie', 2023),
    s('movie', 'Migration', 2023),
    s('movie', 'Despicable Me 4', 2024)
  ],
  paramount: [
    s('movie', 'The Godfather', 1972),
    s('movie', 'The Godfather Part II', 1974),
    s('movie', 'Chinatown', 1974),
    s('movie', 'Raiders of the Lost Ark', 1981),
    s('movie', 'Top Gun', 1986),
    s('movie', 'Forrest Gump', 1994),
    s('movie', 'Braveheart', 1995),
    s('movie', 'Mission: Impossible', 1996),
    s('movie', 'The Truman Show', 1998),
    s('movie', 'Saving Private Ryan', 1998),
    s('movie', 'Transformers', 2007),
    s('movie', 'No Country for Old Men', 2007),
    s('movie', 'There Will Be Blood', 2007),
    s('movie', 'Star Trek', 2009),
    s('movie', 'Shutter Island', 2010),
    s('movie', 'The Wolf of Wall Street', 2013),
    s('movie', 'Interstellar', 2014),
    s('movie', 'Arrival', 2016),
    s('movie', 'A Quiet Place', 2018),
    s('movie', 'Mission: Impossible - Fallout', 2018),
    s('movie', 'Sonic the Hedgehog', 2020),
    s('movie', 'Top Gun: Maverick', 2022),
    s('movie', 'Babylon', 2022),
    s('movie', 'Dungeons & Dragons: Honor Among Thieves', 2023),
    s('movie', 'Mission: Impossible - Dead Reckoning Part One', 2023),
    s('movie', 'Gladiator II', 2024),
    s('movie', 'Sonic the Hedgehog 3', 2024)
  ],
  universal: [
    s('movie', 'Psycho', 1960),
    s('movie', 'Jaws', 1975),
    s('movie', 'E.T. the Extra-Terrestrial', 1982),
    s('movie', 'Scarface', 1983),
    s('movie', 'Back to the Future', 1985),
    s('movie', 'Jurassic Park', 1993),
    s('movie', "Schindler's List", 1993),
    s('movie', 'Apollo 13', 1995),
    s('movie', 'The Big Lebowski', 1998),
    s('movie', 'The Mummy', 1999),
    s('movie', 'Gladiator', 2000),
    s('movie', 'The Fast and the Furious', 2001),
    s('movie', 'The Bourne Identity', 2002),
    s('movie', 'Eternal Sunshine of the Spotless Mind', 2004),
    s('movie', 'Children of Men', 2006),
    s('movie', 'Inglourious Basterds', 2009),
    s('movie', 'Fast Five', 2011),
    s('movie', 'Jurassic World', 2015),
    s('movie', 'Get Out', 2017),
    s('movie', '1917', 2019),
    s('movie', 'Nope', 2022),
    s('movie', 'Oppenheimer', 2023),
    s('movie', 'The Holdovers', 2023),
    s('movie', 'Twisters', 2024),
    s('movie', 'Wicked', 2024)
  ],
  warner: [
    s('movie', 'Casablanca', 1942),
    s('movie', '2001: A Space Odyssey', 1968),
    s('movie', 'The Exorcist', 1973),
    s('movie', 'The Shining', 1980),
    s('movie', 'Blade Runner', 1982),
    s('movie', 'Goodfellas', 1990),
    s('movie', 'Unforgiven', 1992),
    s('movie', 'The Shawshank Redemption', 1994),
    s('movie', 'Heat', 1995),
    s('movie', 'The Matrix', 1999),
    s('movie', "Harry Potter and the Sorcerer's Stone", 2001, { aliases: ["Harry Potter and the Philosopher's Stone"] }),
    s('movie', 'The Lord of the Rings: The Fellowship of the Ring', 2001),
    s('movie', 'The Lord of the Rings: The Return of the King', 2003),
    s('movie', 'The Departed', 2006),
    s('movie', 'The Dark Knight', 2008),
    s('movie', 'Inception', 2010),
    s('movie', 'Harry Potter and the Deathly Hallows: Part 2', 2011),
    s('movie', 'Gravity', 2013),
    s('movie', 'Mad Max: Fury Road', 2015),
    s('movie', 'Blade Runner 2049', 2017),
    s('movie', 'Dunkirk', 2017),
    s('movie', 'Joker', 2019),
    s('movie', 'Dune', 2021, { aliases: ['Dune: Part One'] }),
    s('movie', 'The Batman', 2022),
    s('movie', 'Barbie', 2023),
    s('movie', 'Dune: Part Two', 2024),
    s('movie', 'Sinners', 2025)
  ],
  sony: [
    s('movie', 'Taxi Driver', 1976),
    s('movie', 'Close Encounters of the Third Kind', 1977),
    s('movie', 'Ghostbusters', 1984),
    s('movie', 'Stand by Me', 1986),
    s('movie', 'Groundhog Day', 1993),
    s('movie', 'Bad Boys', 1995),
    s('movie', 'Jumanji', 1995),
    s('movie', 'Men in Black', 1997),
    s('movie', 'Crouching Tiger, Hidden Dragon', 2000),
    s('movie', 'Spider-Man', 2002),
    s('movie', 'Spider-Man 2', 2004),
    s('movie', 'Casino Royale', 2006),
    s('movie', 'Superbad', 2007),
    s('movie', 'Zombieland', 2009),
    s('movie', 'The Social Network', 2010),
    s('movie', 'Moneyball', 2011),
    s('movie', 'Skyfall', 2012),
    s('movie', 'Django Unchained', 2012),
    s('movie', 'Whiplash', 2014),
    s('movie', 'Baby Driver', 2017),
    s('movie', 'Jumanji: Welcome to the Jungle', 2017),
    s('movie', 'Spider-Man: Into the Spider-Verse', 2018),
    s('movie', 'Once Upon a Time in Hollywood', 2019, { aliases: ['Once Upon a Time... in Hollywood'] }),
    s('movie', 'Little Women', 2019),
    s('movie', 'Bullet Train', 2022),
    s('movie', 'Uncharted', 2022),
    s('movie', 'Spider-Man: Across the Spider-Verse', 2023),
    s('movie', 'Bad Boys: Ride or Die', 2024)
  ],
  fox: [
    s('movie', 'The Sound of Music', 1965),
    s('movie', 'Planet of the Apes', 1968),
    s('movie', 'Alien', 1979),
    s('movie', 'Aliens', 1986),
    s('movie', 'Predator', 1987),
    s('movie', 'Die Hard', 1988),
    s('movie', 'Home Alone', 1990),
    s('movie', 'Edward Scissorhands', 1990),
    s('movie', 'Speed', 1994),
    s('movie', 'Independence Day', 1996),
    s('movie', 'Titanic', 1997),
    s('movie', 'Fight Club', 1999),
    s('movie', 'Ice Age', 2002),
    s('movie', 'Master and Commander: The Far Side of the World', 2003),
    s('movie', 'Avatar', 2009),
    s('movie', 'Rise of the Planet of the Apes', 2011),
    s('movie', 'Life of Pi', 2012),
    s('movie', 'Gone Girl', 2014),
    s('movie', 'Kingsman: The Secret Service', 2014),
    s('movie', 'The Martian', 2015),
    s('movie', 'The Revenant', 2015),
    s('movie', 'Hidden Figures', 2016),
    s('movie', 'Bohemian Rhapsody', 2018),
    s('movie', 'Ford v Ferrari', 2019),
    s('movie', 'Avatar: The Way of Water', 2022),
    s('movie', 'Prey', 2022),
    s('movie', 'Kingdom of the Planet of the Apes', 2024),
    s('movie', 'Alien: Romulus', 2024)
  ],
  lionsgate: [
    s('movie', 'American Psycho', 2000),
    s('movie', 'Saw', 2004),
    s('movie', 'Crash', 2004),
    s('movie', '3:10 to Yuma', 2007),
    s('movie', 'The Hurt Locker', 2008),
    s('movie', 'The Cabin in the Woods', 2011),
    s('movie', 'The Hunger Games', 2012),
    s('movie', 'The Hunger Games: Catching Fire', 2013),
    s('movie', 'Now You See Me', 2013),
    s('movie', 'John Wick', 2014),
    s('movie', 'Sicario', 2015),
    s('movie', 'La La Land', 2016),
    s('movie', 'Hacksaw Ridge', 2016),
    s('movie', 'Now You See Me 2', 2016),
    s('movie', 'John Wick: Chapter 2', 2017),
    s('movie', 'Wonder', 2017),
    s('movie', 'John Wick: Chapter 3 - Parabellum', 2019),
    s('movie', 'Knives Out', 2019),
    s('movie', 'John Wick: Chapter 4', 2023),
    s('movie', 'Saw X', 2023),
    s('movie', 'The Hunger Games: The Ballad of Songbirds & Snakes', 2023, {
      aliases: ['The Hunger Games: The Ballad of Songbirds and Snakes']
    }),
    s('movie', "Now You See Me: Now You Don't", 2025)
  ],
  a24: [
    s('movie', 'Spring Breakers', 2012),
    s('movie', 'Under the Skin', 2013),
    s('movie', 'Ex Machina', 2014),
    s('movie', 'Room', 2015),
    s('movie', 'The Witch', 2015, { aliases: ['The VVitch: A New-England Folktale'] }),
    s('movie', 'Moonlight', 2016),
    s('movie', 'The Florida Project', 2017),
    s('movie', 'Lady Bird', 2017),
    s('movie', 'Good Time', 2017),
    s('movie', 'Hereditary', 2018),
    s('movie', 'Eighth Grade', 2018),
    s('movie', 'Midsommar', 2019),
    s('movie', 'The Lighthouse', 2019),
    s('movie', 'Uncut Gems', 2019),
    s('movie', 'Minari', 2020),
    s('movie', 'The Green Knight', 2021),
    s('movie', 'Everything Everywhere All at Once', 2022),
    s('movie', 'Aftersun', 2022),
    s('movie', 'The Whale', 2022),
    s('movie', 'Pearl', 2022),
    s('movie', 'Talk to Me', 2022),
    s('movie', 'Past Lives', 2023),
    s('movie', 'The Zone of Interest', 2023),
    s('movie', 'The Iron Claw', 2023),
    s('movie', 'Sing Sing', 2023),
    s('movie', 'Civil War', 2024),
    s('movie', 'Love Lies Bleeding', 2024),
    s('movie', 'Heretic', 2024),
    s('movie', 'The Brutalist', 2024),
    s('movie', 'Warfare', 2025)
  ],
  ghibli: [
    s('movie', 'Nausicaä of the Valley of the Wind', 1984, { aliases: ['Nausicaa of the Valley of the Wind'], mustGenre: '16' }),
    s('movie', 'Castle in the Sky', 1986, { aliases: ['Laputa: Castle in the Sky'], mustGenre: '16' }),
    s('movie', 'Grave of the Fireflies', 1988, { mustGenre: '16' }),
    s('movie', 'My Neighbor Totoro', 1988, { mustGenre: '16' }),
    s('movie', "Kiki's Delivery Service", 1989, { mustGenre: '16' }),
    s('movie', 'Only Yesterday', 1991, { mustGenre: '16' }),
    s('movie', 'Porco Rosso', 1992, { mustGenre: '16' }),
    s('movie', 'Pom Poko', 1994, { mustGenre: '16' }),
    s('movie', 'Whisper of the Heart', 1995, { mustGenre: '16' }),
    s('movie', 'Princess Mononoke', 1997, { mustGenre: '16' }),
    s('movie', 'Spirited Away', 2001, { mustGenre: '16' }),
    s('movie', 'The Cat Returns', 2002, { mustGenre: '16' }),
    s('movie', "Howl's Moving Castle", 2004, { mustGenre: '16' }),
    s('movie', 'Tales from Earthsea', 2006, { mustGenre: '16' }),
    s('movie', 'Ponyo', 2008, { mustGenre: '16' }),
    s('movie', 'The Secret World of Arrietty', 2010, { aliases: ['Arrietty'], mustGenre: '16' }),
    s('movie', 'From Up on Poppy Hill', 2011, { mustGenre: '16' }),
    s('movie', 'The Wind Rises', 2013, { mustGenre: '16' }),
    s('movie', 'The Tale of the Princess Kaguya', 2013, { mustGenre: '16' }),
    s('movie', 'When Marnie Was There', 2014, { mustGenre: '16' }),
    s('movie', 'The Boy and the Heron', 2023, { mustGenre: '16' })
  ]
};

function writeJsonAtomic(outPath, payload) {
  const tmp = `${outPath}.tmp-${process.pid}`;
  writeFileSync(tmp, payload);
  renameSync(tmp, outPath);
}

export function normTitle(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[·•–—/:.'’`"!?*(),]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingArticle(norm) {
  return norm.replace(/^(?:the|a|an)\s+/, '');
}

export function titlesMatch(candidateName, seed) {
  const cNorm = normTitle(candidateName);
  if (!cNorm) return false;
  const cBare = stripLeadingArticle(cNorm);
  const targets = [seed.title, ...(seed.aliases || [])];
  for (const t of targets) {
    const tNorm = normTitle(t);
    if (!tNorm) continue;
    if (cNorm === tNorm || cBare === stripLeadingArticle(tNorm)) return true;
  }
  return false;
}

function parseYear(val) {
  const m = /(\d{4})/.exec(String(val || ''));
  if (!m) return 0;
  const y = Number(m[1]);
  return y >= 1915 && y <= CURRENT_YEAR + 2 ? y : 0;
}

function parseRuntimeMinutes(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  const str = String(val || '').trim().toLowerCase();
  if (!str) return 0;
  const hm = /(\d+)\s*h(?:ours?|rs?)?\s*(\d+)\s*m/.exec(str);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const hOnly = /^(\d+)\s*h(?:ours?|rs?)?$/.exec(str);
  if (hOnly) return Number(hOnly[1]) * 60;
  const mins = /(\d+)\s*(?:min|m\b)/.exec(str);
  if (mins) return Number(mins[1]);
  const plain = /^(\d+)$/.exec(str);
  return plain ? Number(plain[1]) : 0;
}

function parseRating(val) {
  const sVal = String(val ?? '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(sVal)) return '';
  const n = Number(sVal);
  if (!Number.isFinite(n) || n <= 0 || n > 10) return '';
  return n.toFixed(1);
}

function parseReleased(releasedRaw, yearStr) {
  const raw = String(releasedRaw || '').trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso) return iso[1];
  return yearStr && /^\d{4}$/.test(yearStr) ? yearStr : '';
}

function extractImdbId(m) {
  for (const cand of [m?.imdb_id, m?.id]) {
    const clean = String(cand || '').replace(/:.*$/, '').trim();
    if (/^tt\d+$/i.test(clean)) return clean;
  }
  if (Array.isArray(m?.links)) {
    for (const l of m.links) {
      const hit = /imdb\.com\/title\/(tt\d+)/i.exec(String(l?.url || ''));
      if (hit) return hit[1];
    }
  }
  return '';
}

function extractGenreIds(meta) {
  const ids = new Set();
  for (const g of [...(meta?.genres || []), ...(meta?.genre || [])]) {
    if (typeof g === 'number') {
      ids.add(String(g));
    } else if (typeof g === 'string') {
      const mapped = GENRE_NAME_TO_ID[g.trim().toLowerCase()];
      if (mapped) ids.add(mapped);
    }
  }
  for (const id of meta?.genre_ids || []) ids.add(String(id));
  return ids;
}

async function fetchJson(url, timeoutMs = 12_000, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'EasyPlay-feeds/3.3' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) return null;
    } catch {
      /* transient error: retry */
    }
    if (attempt < retries) await wait(400 * (attempt + 1));
  }
  return null;
}

async function cinemetaSearch(type, q) {
  const u = `${CINEMETA}/catalog/${type}/top/search=${encodeURIComponent(q)}.json`;
  const data = await fetchJson(u, 12_000, 2);
  return Array.isArray(data?.metas) ? data.metas : [];
}

async function tmdbAddonSearch(type, q) {
  const u = `${TMDB_ADDON}/catalog/${type}/tmdb.search/search=${encodeURIComponent(q)}.json`;
  const data = await fetchJson(u, 12_000, 1);
  return Array.isArray(data?.metas) ? data.metas : [];
}

async function fetchFullMeta(type, imdbId) {
  const cData = await fetchJson(`${CINEMETA}/meta/${type}/${imdbId}.json`, 12_000, 2);
  const cm = cData?.meta || null;
  const hasCore = cm && parseRating(cm.imdbRating) && parseReleased(cm.released, '') && parseRuntimeMinutes(cm.runtime) > 0;
  if (hasCore) return cm;

  const tData = await fetchJson(`${TMDB_ADDON}/meta/${type}/${imdbId}.json`, 12_000, 1);
  const tm = tData?.meta || null;
  if (!cm) return tm;
  if (!tm) return cm;

  return {
    ...tm,
    ...cm,
    imdbRating: parseRating(cm.imdbRating) || parseRating(tm.imdbRating) || '',
    released: parseReleased(cm.released, '') || parseReleased(tm.released, '') || '',
    runtime: parseRuntimeMinutes(cm.runtime) > 0 ? cm.runtime : tm.runtime || '',
    genres: (cm.genres?.length ? cm.genres : cm.genre?.length ? cm.genre : tm.genres || tm.genre || []),
    moviedb_id: cm.moviedb_id || (String(tm.id || '').startsWith('tmdb:') ? String(tm.id).slice(5) : ''),
    poster: cm.poster || tm.poster || ''
  };
}

function matchesIdExpr(expr, idSet) {
  const str = String(expr || '').trim();
  if (!str) return true;
  if (str.includes('|')) {
    return str.split('|').some((part) => idSet.has(part.trim()));
  }
  return str.split(',').every((part) => idSet.has(part.trim()));
}

function excludesIdExpr(expr, idSet) {
  const str = String(expr || '').trim();
  if (!str) return true;
  if (!idSet.size) return false;
  const banned = str.split(/[,|]/).map((x) => x.trim()).filter(Boolean);
  return banned.every((id) => !idSet.has(id));
}

export function tagGroups(title, metaCtx, groups) {
  if (!Array.isArray(groups) || !groups.length) return undefined;
  const tags = [];
  const y = parseYear(title.year);
  const genreIds = metaCtx?.genreIds || new Set();
  const keywordIds = metaCtx?.keywordIds || new Set();
  const networkIds = metaCtx?.networkIds || new Set();
  const runtime = Number(metaCtx?.runtime || 0);

  for (const g of groups) {
    let hasRule = false;
    let ok = true;

    if (g.kind) {
      hasRule = true;
      if (g.kind !== (title.type === 'series' ? 'tv' : 'movie')) ok = false;
    }
    if (ok && g.from) {
      hasRule = true;
      if (!y || y < Number(g.from)) ok = false;
    }
    if (ok && g.to) {
      hasRule = true;
      if (!y || y > Number(g.to)) ok = false;
    }
    if (ok && g.match) {
      hasRule = true;
      try {
        if (!new RegExp(g.match, 'i').test(title.name)) ok = false;
      } catch {
        ok = false;
      }
    }
    if (ok && g.with_genres) {
      hasRule = true;
      if (!matchesIdExpr(g.with_genres, genreIds)) ok = false;
    }
    if (ok && g.without_genres) {
      hasRule = true;
      if (!excludesIdExpr(g.without_genres, genreIds)) ok = false;
    }
    if (ok && g.with_keywords) {
      hasRule = true;
      if (!matchesIdExpr(g.with_keywords, keywordIds)) ok = false;
    }
    if (ok && g['with_runtime.lte']) {
      hasRule = true;
      if (!runtime || runtime > Number(g['with_runtime.lte'])) ok = false;
    }
    if (ok && g.with_networks) {
      hasRule = true;
      if (!matchesIdExpr(g.with_networks, networkIds)) ok = false;
    }

    if (hasRule && ok) tags.push(g.id);
  }
  return tags.length ? tags : undefined;
}

async function resolveSeed(seed) {
  const candidates = [];
  const primary = await cinemetaSearch(seed.type, seed.title);
  candidates.push(...primary);

  const pickBest = (list) => {
    const valid = [];
    for (const m of list) {
      const id = extractImdbId(m);
      if (!id || !m?.name) continue;
      const name = String(m.name).trim();
      if (POLLUTION_NAME_RE.test(name)) continue;
      if (!titlesMatch(name, seed)) continue;
      const y = parseYear(m.releaseInfo || m.year || m.released);
      if (!y || Math.abs(y - seed.year) > 1) continue;
      const exactYear = y === seed.year ? 0 : 1;
      const exactName = normTitle(name) === normTitle(seed.title) ? 0 : 1;
      valid.push({ id, m, score: exactYear * 10 + exactName });
    }
    valid.sort((a, b) => a.score - b.score);
    return valid;
  };

  let ranked = pickBest(candidates);
  if (!ranked.length) {
    const fallback = await tmdbAddonSearch(seed.type, seed.title);
    ranked = pickBest(fallback);
  }
  if (!ranked.length && seed.aliases?.length) {
    for (const alias of seed.aliases) {
      const alt = await cinemetaSearch(seed.type, alias);
      ranked = pickBest(alt);
      if (ranked.length) break;
    }
  }
  if (seed.imdb && !ranked.some((c) => c.id === seed.imdb)) {
    ranked.push({ id: seed.imdb, m: { id: seed.imdb, name: seed.title, year: String(seed.year) }, score: 50 });
  }

  for (const cand of ranked.slice(0, 6)) {
    const full = await fetchFullMeta(seed.type, cand.id);
    const meta = full || cand.m;
    const name = String(meta?.name || cand.m.name || '').trim();
    if (!name || POLLUTION_NAME_RE.test(name)) continue;
    if (POLLUTION_DESC_RE.test(String(meta?.description || ''))) continue;

    // Catalog search uses original release year (important for Japanese/foreign films where
    // Cinemeta full meta sometimes reports a later US theatrical release year).
    const candYear = parseYear(cand.m.releaseInfo || cand.m.year || cand.m.released);
    const metaYear = parseYear(meta?.year || meta?.releaseInfo || meta?.released);
    const candMatches = candYear && Math.abs(candYear - seed.year) <= 1;
    const metaMatches = metaYear && Math.abs(metaYear - seed.year) <= 1;
    if (!candMatches && !metaMatches) continue;
    if (!titlesMatch(name, seed)) continue;

    const genreIds = extractGenreIds(meta);
    if (seed.mustGenre && !matchesIdExpr(seed.mustGenre, genreIds)) continue;

    let runtime = parseRuntimeMinutes(meta?.runtime);
    if (seed.maxRuntime && (!runtime || runtime > seed.maxRuntime)) continue;
    if (!runtime && seed.short) runtime = 10;

    const bestYear = candMatches
      ? (metaMatches && Math.abs(metaYear - seed.year) < Math.abs(candYear - seed.year) ? metaYear : candYear)
      : metaYear;
    const yearStr = String(bestYear);
    const released = parseReleased(meta?.released, yearStr);
    const rating = parseRating(meta?.imdbRating || cand.m.imdbRating);
    const poster = String(meta?.poster || cand.m.poster || `https://images.metahub.space/poster/small/${cand.id}/img`).trim();
    if (!/^https?:\/\//i.test(poster)) continue;

    const tmdbRaw = meta?.moviedb_id || cand.m.moviedb_id || (String(cand.m.id || '').startsWith('tmdb:') ? String(cand.m.id).slice(5) : '');
    const tmdb = tmdbRaw ? String(tmdbRaw) : '';

    return {
      title: {
        id: cand.id,
        ...(tmdb ? { tmdb } : {}),
        type: seed.type,
        name,
        year: yearStr,
        ...(released ? { released } : {}),
        rating,
        poster
      },
      metaCtx: {
        genreIds,
        keywordIds: new Set(seed.keywords || []),
        networkIds: new Set(seed.networks || []),
        runtime
      }
    };
  }
  return null;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        results[idx] = await worker(items[idx], idx);
      }
    })
  );
  return results;
}

async function buildKeylessBrand(b) {
  const seeds = KEYLESS_SEEDS[b.id] || [];
  const resolved = await runPool(seeds, 6, (seed) => resolveSeed(seed));
  const seen = new Map();
  for (const entry of resolved) {
    if (!entry || seen.has(entry.title.id)) continue;
    const tags = tagGroups(entry.title, entry.metaCtx, b.groups);
    seen.set(entry.title.id, {
      ...entry.title,
      ...(tags ? { tags } : {})
    });
  }
  const titles = [...seen.values()];
  const groups = (b.groups || [])
    .filter((g) => titles.some((t) => (t.tags || []).includes(g.id)))
    .map((g) => ({ id: g.id, name: g.name }));
  return {
    id: b.id,
    name: b.name,
    color: b.color || '#FFFFFF',
    groups,
    titles
  };
}

export async function tmdb(path, params = {}) {
  if (!key) throw new Error('TMDB_KEY env var is required');
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  const bearer = key.length > 40;
  if (!bearer) u.searchParams.set('api_key', key);
  for (let i = 0; ; i++) {
    await slot();
    try {
      const r = await fetch(u, {
        ...(bearer ? { headers: { Authorization: `Bearer ${key}` } } : {}),
        signal: AbortSignal.timeout(15_000)
      });
      if (r.status === 429 && i < 6) {
        await wait(1200 * (i + 1));
        continue;
      }
      if (!r.ok) throw new Error(`TMDB ${r.status} for ${path}`);
      return r.json();
    } catch (e) {
      if (i >= 4) throw e;
      await wait(600 * (i + 1));
    }
  }
}

export async function discover(kind, params, maxPages = 5) {
  const out = [];
  for (let p = 1; p <= maxPages; p++) {
    const data = await tmdb(`/discover/${kind}`, { ...params, page: p });
    const list = data.results || [];
    if (!list.length) break;
    out.push(...list);
    if (p >= (data.total_pages || 1)) break;
  }
  return out;
}

export async function toTitle(kind, item, knownImdb) {
  const id = String(item.id || '');
  if (!id || !item.poster_path) return null;
  const imdb =
    knownImdb ||
    (await tmdb(`/${kind}/${id}/external_ids`)
      .then((d) => d.imdb_id || '')
      .catch(() => ''));
  if (!imdb || !imdb.startsWith('tt')) return null;
  const date = kind === 'movie' ? item.release_date || '' : item.first_air_date || '';
  const year = date.slice(0, 4);
  if (!/^\d{4}$/.test(year)) return null;
  const name = String(item.title || item.name || '').trim();
  if (!name || POLLUTION_NAME_RE.test(name)) return null;
  return {
    id: imdb,
    tmdb: id,
    type: kind === 'movie' ? 'movie' : 'series',
    name,
    year,
    ...(date ? { released: date.slice(0, 10) } : {}),
    rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
    poster: `${IMG}${item.poster_path}`
  };
}

function writeBrandShards(dir, titles) {
  mkdirSync(dir, { recursive: true });
  const written = new Set();
  const movies = titles.filter((x) => x.type === 'movie');
  const series = titles.filter((x) => x.type === 'series');
  for (const [k, arr] of [['movie', movies], ['series', series]]) {
    for (let i = 0; i < arr.length; i += PER_FILE) {
      const fname = `${k}-${i / PER_FILE + 1}.json`;
      writeJsonAtomic(join(dir, fname), JSON.stringify(arr.slice(i, i + PER_FILE)) + '\n');
      written.add(fname);
    }
  }
  // Prune stale shard files (e.g. movie-2.json or empty series-1.json left over from earlier runs)
  for (const entry of readdirSync(dir)) {
    if (/^(?:movie|series)-\d+\.json$/.test(entry) && !written.has(entry)) {
      unlinkSync(join(dir, entry));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const outPath = process.argv[2] || join(ROOT, 'feeds', 'collections.json');
  const brandsDir = process.argv[3] || join(ROOT, 'feeds', 'brands');
  const spec = JSON.parse(readFileSync(join(ROOT, 'feeds', 'brands.json'), 'utf8'));
  const prev = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : { platforms: {} };
  const platforms = {};

  for (const [platId, platObj] of Object.entries(spec.platforms || {})) {
    const list = Array.isArray(platObj) ? platObj : (platObj?.brands || []);
    const built = [];
    for (const b of list) {
      let brandOut;
      if (key) {
        const seen = new Map();
        const metaMap = new Map();
        const pages = Math.min(b.pages || 3, 5);
        for (const q of b.queries || []) {
          const kind = q.kind === 'tv' ? 'tv' : 'movie';
          const params = { sort_by: 'popularity.desc' };
          if (q.with_companies) params.with_companies = q.with_companies;
          if (q.with_networks) params.with_networks = q.with_networks;
          const raw = await discover(kind, params, pages);
          for (const r of raw) {
            const t = await toTitle(kind, r);
            if (!t) continue;
            if (q.match && !new RegExp(q.match, 'i').test(t.name)) continue;
            if (!seen.has(t.id)) {
              seen.set(t.id, t);
              metaMap.set(t.id, {
                genreIds: new Set((r.genre_ids || []).map(String)),
                keywordIds: new Set(),
                networkIds: new Set(q.with_networks ? String(q.with_networks).split('|') : []),
                runtime: 0
              });
            }
          }
        }
        // Supplement TMDB group queries for keywords, runtime, or single networks
        for (const g of b.groups || []) {
          if (!g.with_keywords && !g['with_runtime.lte'] && !g.with_networks) continue;
          const kinds = g.kind ? [g.kind] : ['movie', 'tv'];
          for (const kind of kinds) {
            const baseQ = (b.queries || []).find((q) => (q.kind || 'movie') === kind);
            const params = { sort_by: 'popularity.desc' };
            if (baseQ?.with_companies) params.with_companies = baseQ.with_companies;
            if (g.with_networks) params.with_networks = g.with_networks;
            if (g.with_keywords) params.with_keywords = g.with_keywords;
            if (g['with_runtime.lte']) params['with_runtime.lte'] = g['with_runtime.lte'];
            if (g.without_genres) params.without_genres = g.without_genres;
            const raw = await discover(kind, params, 2);
            for (const r of raw) {
              const t = await toTitle(kind, r);
              if (!t) continue;
              if (!seen.has(t.id)) {
                seen.set(t.id, t);
                metaMap.set(t.id, { genreIds: new Set((r.genre_ids || []).map(String)), keywordIds: new Set(), networkIds: new Set(), runtime: 0 });
              }
              const ctx = metaMap.get(t.id);
              if (g.with_keywords) for (const kw of String(g.with_keywords).split(/[,|]/)) ctx.keywordIds.add(kw.trim());
              if (g.with_networks) for (const nw of String(g.with_networks).split(/[,|]/)) ctx.networkIds.add(nw.trim());
              if (g['with_runtime.lte'] && !ctx.runtime) ctx.runtime = Number(g['with_runtime.lte']);
            }
          }
        }
        const titles = [...seen.values()].map((t) => {
          const tags = tagGroups(t, metaMap.get(t.id), b.groups);
          return tags ? { ...t, tags } : t;
        });
        const groups = (b.groups || [])
          .filter((g) => titles.some((t) => (t.tags || []).includes(g.id)))
          .map((g) => ({ id: g.id, name: g.name }));
        brandOut = { id: b.id, name: b.name, color: b.color || '#FFFFFF', groups, titles };
      } else {
        brandOut = await buildKeylessBrand(b);
      }

      if (!brandOut.titles.length) {
        const prevBrand = (prev.platforms?.[platId]?.brands || []).find((x) => x.id === b.id);
        if (prevBrand?.titles?.length) built.push(prevBrand);
        continue;
      }

      writeBrandShards(join(brandsDir, b.id), brandOut.titles);
      built.push(brandOut);
      const rated = brandOut.titles.filter((t) => t.rating).length;
      console.log(`  ${platId}/${b.id}: ${brandOut.titles.length} titles (${rated} rated), groups=[${brandOut.groups.map((g) => g.id).join(',')}]`);
    }
    if (built.length) platforms[platId] = { brands: built };
  }
  writeJsonAtomic(outPath, JSON.stringify({ updated: Math.floor(Date.now() / 1000), platforms }) + '\n');
  console.log(`wrote ${outPath} (${Object.keys(platforms).length} platforms)`);
}
