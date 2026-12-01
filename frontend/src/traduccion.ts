// El catálogo de Amazon está en inglés. Para que una búsqueda en español funcione, las palabras
// más comunes de la tienda se traducen antes de buscar (y se le dice al usuario qué se buscó).

const DICCIONARIO: Record<string, string> = {
  perro: "dog", perrito: "puppy", cachorro: "puppy", gato: "cat", gatito: "kitten", pez: "fish", peces: "fish",
  pajaro: "bird", ave: "bird", loro: "parrot", perico: "parakeet", conejo: "rabbit", hamster: "hamster",
  cobayo: "guinea pig", tortuga: "turtle", reptil: "reptile", caballo: "horse", huron: "ferret", serpiente: "snake",
  juguete: "toy", pelota: "ball", hueso: "bone", peluche: "plush", cuerda: "rope", mordedera: "chew", mordedor: "chew",
  correa: "leash", collar: "collar", arnes: "harness", placa: "tag", bozal: "muzzle",
  cama: "bed", cojin: "cushion", manta: "blanket", cobija: "blanket", casa: "house", jaula: "cage", corral: "playpen",
  transportadora: "carrier", mochila: "backpack", rampa: "ramp", puerta: "door", reja: "gate",
  comida: "food", alimento: "food", croquetas: "dry food", lata: "can", premio: "treat", premios: "treats", golosina: "treat",
  snack: "treat", vitamina: "vitamin", suplemento: "supplement",
  plato: "bowl", tazon: "bowl", comedero: "feeder", bebedero: "water fountain", fuente: "fountain", automatico: "automatic",
  arena: "litter", arenero: "litter box", pala: "scoop", tapete: "mat", panal: "pad", panales: "diapers", bolsa: "bags",
  cepillo: "brush", peine: "comb", champu: "shampoo", shampoo: "shampoo", cortaunas: "nail clipper", unas: "nail",
  dientes: "dental", dental: "dental", pulgas: "flea", garrapatas: "tick", olor: "odor", manchas: "stain", limpiador: "cleaner",
  rascador: "scratcher", arbol: "tree", hierba: "catnip", catnip: "catnip", laser: "laser", pluma: "feather", raton: "mouse",
  acuario: "aquarium", pecera: "fish tank", filtro: "filter", bomba: "pump", calentador: "heater", termometro: "thermometer",
  luz: "light", lampara: "lamp", grava: "gravel", planta: "plant", plantas: "plants", decoracion: "decor", agua: "water",
  terrario: "terrarium", sustrato: "substrate", calor: "heat", heno: "hay", rueda: "wheel", semillas: "seed", alpiste: "bird seed",
  silla: "saddle", montura: "saddle", ropa: "apparel", sueter: "sweater", chaleco: "vest", impermeable: "raincoat", botas: "boots",
  entrenamiento: "training", silbato: "whistle", clicker: "clicker", calmante: "calming", ansiedad: "anxiety",
  grande: "large", mediano: "medium", chico: "small", pequeno: "small", negro: "black", rojo: "red", azul: "blue", rosa: "pink",
};
const VACIAS = new Set(["de", "del", "para", "la", "el", "los", "las", "un", "una", "con", "y", "en", "mi", "por"]);

export const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function palabra(p: string): string | null {
  if (DICCIONARIO[p]) return DICCIONARIO[p];
  if (p.endsWith("es") && DICCIONARIO[p.slice(0, -2)]) return DICCIONARIO[p.slice(0, -2)];
  if (p.endsWith("s") && DICCIONARIO[p.slice(0, -1)]) return DICCIONARIO[p.slice(0, -1)];
  return null;
}

/** Devuelve la consulta en inglés si alguna palabra se tradujo; si no, null. */
export function traducir(consulta: string): string | null {
  const palabras = sinAcentos(consulta).split(/\s+/).filter(Boolean);
  let cambio = false;
  const salida: string[] = [];
  for (const p of palabras) {
    const t = palabra(p);
    if (t) {
      cambio = cambio || t !== p;
      salida.push(t);
    } else if (!VACIAS.has(p)) salida.push(p);
    else cambio = true;
  }
  return cambio && salida.length ? salida.join(" ") : null;
}
