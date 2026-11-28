"""Etiquetas en español para los tipos de mascota y las categorías de producto."""

from __future__ import annotations

# (clave en los datos, etiqueta)
TIPOS_MASCOTA: list[tuple[str, str]] = [
    ("Dogs", "Perros"),
    ("Cats", "Gatos"),
    ("Fish & Aquatic Pets", "Peces y acuarios"),
    ("Birds", "Aves"),
    ("Small Animals", "Pequeños animales"),
    ("Reptiles & Amphibians", "Reptiles y anfibios"),
    ("Horses", "Caballos"),
]
ETIQUETA_TIPO = dict(TIPOS_MASCOTA)

CATEGORIAS: dict[str, str] = {
    "Collars, Harnesses & Leashes": "Collares, arneses y correas",
    "Toys": "Juguetes",
    "Treats": "Premios y snacks",
    "Apparel & Accessories": "Ropa y accesorios",
    "Apparel": "Ropa",
    "Grooming": "Aseo y cuidado",
    "Health Supplies": "Salud",
    "Food": "Alimento",
    "Feeding & Watering Supplies": "Comederos y bebederos",
    "Carriers & Travel Products": "Transporte y viaje",
    "Carriers & Strollers": "Transportadoras y carriolas",
    "Carriers": "Transportadoras",
    "Beds & Furniture": "Camas y muebles",
    "Training & Behavior Aids": "Entrenamiento y conducta",
    "Litter & Housebreaking": "Arena y control de necesidades",
    "Crates, Houses & Pens": "Jaulas, casas y corrales",
    "Doors, Gates & Ramps": "Puertas, rejas y rampas",
    "Cat Doors, Steps, Nets & Pens": "Puertas, escalones y redes",
    "Flea & Tick Control": "Control de pulgas y garrapatas",
    "Repellents & Training Aids": "Repelentes y entrenamiento",
    "Aquarium Pumps & Filters": "Bombas y filtros",
    "Aquarium Décor": "Decoración de acuario",
    "Aquarium Water Treatments": "Tratamiento del agua",
    "Aquarium Lights": "Iluminación de acuario",
    "Aquarium Cleaners": "Limpieza de acuario",
    "Aquariums & Fish Bowls": "Acuarios y peceras",
    "Aquarium Heaters & Chillers": "Calentadores y enfriadores",
    "Aquarium Substrate": "Sustratos",
    "Aquarium Thermometers": "Termómetros de acuario",
    "Aquarium Test Kits": "Pruebas de agua",
    "Automatic Feeders": "Alimentadores automáticos",
    "Breeding Tanks": "Criaderos",
    "Birdcage Accessories": "Accesorios para jaulas",
    "Birdcages": "Jaulas para aves",
    "Bird Diapers": "Pañales para aves",
    "Houses & Habitats": "Casas y hábitats",
    "Exercise Wheels": "Ruedas de ejercicio",
    "Odor & Stain Removers": "Eliminadores de olor y manchas",
    "Terrarium Heat Lamps & Mats": "Lámparas y tapetes de calor",
    "Habitat Décor": "Decoración de hábitat",
    "Terrariums": "Terrarios",
    "Habitat Lighting": "Iluminación de hábitat",
    "Terrarium Bedding, Sand & Substrate": "Sustratos y arena",
    "Terrarium Bowls": "Recipientes",
    "Terrarium Covers": "Tapas de terrario",
    "Handling Tools": "Herramientas de manejo",
    "Terrarium Thermometers": "Termómetros de terrario",
    "Terrarium Hygrometers": "Higrómetros",
    "Harnesses": "Arneses",
    "Stable Supplies": "Establo",
    "Grooming & Bathing Supplies": "Aseo y baño",
    "Boots & Wraps": "Botas y vendajes",
    "Horse Blankets & Sheets": "Mantas para caballo",
    "Farrier Supplies": "Herraje",
}


def etiqueta_categoria(clave: str) -> str:
    return CATEGORIAS.get(clave, clave)
