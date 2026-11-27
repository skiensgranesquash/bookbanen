/**
 * Genererer en lesbar, tre-ords klippekortkode (f.eks. "sol-tiger-fjord") i
 * stedet for en tilfeldig streng med bokstaver/tall – lettere å lese opp,
 * skrive inn på en mobil, og skrive for hånd på en utskrift. Rent ASCII med
 * vilje (ingen æøå), slik at den aldri feiltolkes i en URL, e-post eller når
 * den tastes inn på en annen enhet/tastaturoppsett enn den ble generert på.
 * Lagres og sammenlignes alltid i små bokstaver (se getKlippekortByCode i
 * lib/db/local.ts og lib/db/supabase.ts).
 */
const WORDS = [
  "sol", "mane", "fjord", "tiger", "ravn", "bjorn", "ulv", "orn",
  "fjell", "skog", "elv", "foss", "stjerne", "vind", "bolge", "stein",
  "lynx", "falk", "hval", "delfin", "kobra", "panter", "gaupe", "jerv",
  "myr", "li", "dal", "topp", "bre", "sund", "vik", "holme",
  "lyn", "torden", "regnbue", "nordlys",
] as const;

/** Trekker 3 DISTINKTE ord tilfeldig og slår dem sammen med bindestrek. */
export function generateKlippekortCode(): string {
  const pool = [...WORDS];
  const chosen: string[] = [];
  while (chosen.length < 3 && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    chosen.push(pool[index]);
    pool.splice(index, 1);
  }
  return chosen.join("-");
}
