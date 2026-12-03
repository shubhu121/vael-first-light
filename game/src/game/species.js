/** The eight species the survey asks the player to catalogue. */
export const SPECIES = [
  {
    id: 'frond',
    name: 'Frond Tree',
    latin: 'Arbor velae',
    hint: 'Tall trees with broad teal and magenta leaves, on the valley floor.',
    text: 'The tallest plant on the valley floor. Its braided trunk is three stems fused in youth, and each leaf is a single blade up to four metres long, veined magenta where the light catches it. The blades turn edge-on as night falls.'
  },
  {
    id: 'palm',
    name: 'Fan Palm',
    latin: 'Ventus flabellum',
    hint: 'Feathery crowns on the eastern hill and the rocky outcrop; small rosettes in the meadow.',
    text: 'A ridge specialist. The crown is a ring of feathery fronds that sheds the constant updraught off the lake, and the trunk leans with the prevailing wind and never straightens. Young plants grow as low rosettes in the meadow.'
  },
  {
    id: 'bulb',
    name: 'Lantern Bulb',
    latin: 'Lucerna bulbosa',
    hint: 'Glowing yellow orbs on thin stems, close to the stream.',
    text: 'Each stem carries a single sphere that shines without heat. The light is a by-product of the plant’s mineral metabolism and it brightens as dusk deepens. Bulbs cluster where the stream keeps the soil wet.'
  },
  {
    id: 'fern',
    name: 'Gilt Fern',
    latin: 'Filix aurea',
    hint: 'Golden ferns among the rocks and under the frond trees.',
    text: 'A ground fern that stores the day’s warmth in its fronds, which stay gold long after the sun has set. It prefers the shelter of boulders and the roots of frond trees.'
  },
  {
    id: 'coral',
    name: 'Ember Coral',
    latin: 'Corallium ignis',
    hint: 'Rust-red branching growths on the rocky rise west of the overlook.',
    text: 'Neither plant nor animal by Earth standards, this branching colony anchors to rock and feeds on mineral-rich mist. Its tips flush from rust to cream as the evening wind picks up.'
  },
  {
    id: 'fluted',
    name: 'Fluted Bulb',
    latin: 'Bulbus striatus',
    hint: 'Striped purple rosettes in the open meadow.',
    text: 'A rosette of striped horns that swells with water after rain. The pale bands glow faintly at night, which is thought to warn off the hoverflies that graze on them.'
  },
  {
    id: 'grass',
    name: 'Violet Sward',
    latin: 'Gramen purpureum',
    hint: 'The violet grass that covers the valley floor.',
    text: 'The meadow itself: a dense, low grass that is purple from root to tip. The pigment shields it from the giant planet’s reflected light, which at dusk is stronger than the sunlight.'
  },
  {
    id: 'reed',
    name: 'Stillwater Reed',
    latin: 'Typha quieta',
    hint: 'Tall reeds with magenta heads along the lake shore and the stream.',
    text: 'Grows only where the water is shallow and still. Its seed heads are magenta and faintly luminous, and the hollow stems hum in the evening wind.'
  }
];

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
