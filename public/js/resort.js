/* Everything about the resort is in this file: rooms, prices, rules, places and photos.
   Change a value here and the whole site follows. All prices and room numbers are samples.
   With the server running, the admin page can also change a room's price and how many there are. */

const RULES = {
  offer: { percent: 10, nights: 3 }, // money off longer stays
  cancelHours: 48, // free cancellation ends this long before check-in
  checkIn: 14, // 2 pm
  checkOut: 11, // 11 am
  maxRooms: 5,
  maxNights: 30,
  maxAhead: 500, // days, about 16 months
};

/* count   = how many of this room the resort has
   taken   = already booked on any night (sample)
   weekend = extra ones booked on Friday and Saturday nights (sample) */
const ROOMS = [
  {
    id: 'garden-room',
    name: 'Garden Room',
    price: 9500,
    sleeps: 2,
    count: 6,
    taken: 2,
    weekend: 1,
    about: 'Warm teak, low lamps and a private strip of garden behind sliding glass.',
    bed: '1 king bed',
    view: 'Walled garden',
    size: '34 m²',
    beach: '3 min walk',
    access: 'No steps, wide bathroom door',
    amenities: ['Outdoor wash area', 'Writing desk', 'Air conditioning'],
    more: ['Tea and filter coffee tray', 'Cotton robes', 'Free Wi-Fi', 'Mini fridge'],
    photos: [
      ['garden-1', 'King bed with teal cushions beside sliding doors that open to a small garden'],
      ['garden-2', 'Long stone basin and two round mirrors against a thatched wall outdoors'],
      ['garden-3', 'Stone bathtub beside a potted palm under a skylight'],
    ],
  },
  {
    id: 'courtyard-room',
    name: 'Courtyard Room',
    price: 12500,
    sleeps: 3,
    count: 4,
    taken: 1,
    weekend: 1,
    about: 'A four-poster bed under a high thatched roof, with a stone bath open to the sky.',
    bed: '1 king four-poster',
    view: 'Frangipani courtyard',
    size: '46 m²',
    beach: '3 min walk',
    access: '2 low steps at the door',
    amenities: ['Open-air stone bath', 'Extra bed on request', 'Ceiling fan and AC'],
    more: ['Carved wooden chests', 'Mosquito net', 'Free Wi-Fi', 'Evening turn-down'],
    photos: [
      ['courtyard-1', 'Four-poster bed with white curtains under a high thatched roof'],
      ['courtyard-2', 'Round stone bathtub against a sunlit stone wall'],
    ],
  },
  {
    id: 'sea-room',
    name: 'Sea Room',
    price: 16000,
    sleeps: 2,
    count: 4,
    taken: 1,
    weekend: 2,
    about: 'Folding doors, a wooden deck and nothing between you and the water.',
    bed: '1 king bed',
    view: 'Open sea',
    size: '42 m²',
    beach: '1 min walk',
    access: '4 steps down to the deck',
    amenities: ['Private sea deck', 'Bath with a sea view', 'Air conditioning'],
    more: ['Two sun loungers', 'Outdoor shower', 'Free Wi-Fi', 'Mini bar'],
    photos: [
      ['sea-1', 'Wooden folding doors open onto a deck and a turquoise sea'],
      ['sea-2', 'White freestanding bathtub facing the sea through full-height glass'],
    ],
  },
  {
    id: 'family-suite',
    name: 'Family Suite',
    price: 19500,
    sleeps: 4,
    count: 3,
    taken: 1,
    weekend: 1,
    about: 'Two big beds side by side, cool painted floors and a door straight out to the palms.',
    bed: '2 queen beds',
    view: 'Coconut grove',
    size: '58 m²',
    beach: '2 min walk',
    access: '1 low step, room for a cot',
    amenities: ['Cot free on request', 'Second sitting room', 'Air conditioning'],
    more: ['Children’s menu', 'Board games', 'Free Wi-Fi', 'Mini fridge'],
    photos: [
      ['family-1', 'Two queen beds with red cushions and white nets, beside an open door to palm trees'],
      ['family-2', 'Bright bedroom with a white bed, a wooden desk and patterned floor tiles'],
    ],
  },
  {
    id: 'pool-villa',
    name: 'Pool Villa',
    price: 32000,
    sleeps: 3,
    count: 2,
    taken: 0,
    weekend: 2,
    about: 'Your own pool, a shaded pavilion and a bedroom under the rafters.',
    bed: '1 king bed and a daybed',
    view: 'Private pool and garden',
    size: '120 m²',
    beach: '2 min walk',
    access: 'No steps on the ground floor',
    amenities: ['Private pool', 'Pavilion with kitchen', 'Flower bath'],
    more: ['Breakfast by the pool', 'Personal host', 'Free Wi-Fi', 'Late check-out when free'],
    photos: [
      ['villa-1', 'Private pool with a swing and a wood-lined pavilion beside a planted wall'],
      ['pool-day', 'Lap pool with two loungers under palms, looking towards the sea'],
      ['villa-3', 'Bedroom with a white net, green cushions and a glass wall facing the trees'],
      ['villa-4', 'Stone bath edged with pink petals and marigolds'],
    ],
  },
];

/* Add-ons. months lists when the add-on runs (1 = January). No list means all year. */
const EXTRAS = [
  { id: 'pickup', name: 'Airport pick-up', price: 3000, per: 'trip' },
  {
    id: 'island',
    name: 'St Mary’s Island boat trip',
    price: 1200,
    per: 'person',
    months: [10, 11, 12, 1, 2, 3, 4, 5],
    off: 'No boats from June to September',
  },
  {
    id: 'yakshagana',
    name: 'Yakshagana evening',
    price: 800,
    per: 'person',
    months: [11, 12, 1, 2, 3, 4, 5],
    off: 'Shows run from November to May',
  },
  { id: 'dinner', name: 'Dinner on the sand', price: 1800, per: 'person' },
];

const PLACES = [
  {
    id: 'st-marys',
    name: 'St Mary’s Island',
    away: 'About 30 minutes by boat from Malpe',
    extra: 'island',
    photo: 'st-marys',
    map: 'St Mary’s Islands, Malpe',
    alt: 'Dark basalt columns and tall coconut palms on St Mary’s Island',
    text: 'Columns of black basalt, white sand and coconut palms. The boats stop for the monsoon, from June to September.',
  },
  {
    id: 'malpe',
    name: 'Malpe Beach',
    away: 'A short walk along the sand',
    photo: 'malpe-walk',
    map: 'Malpe Beach, Udupi',
    alt: 'Stone sea walk at Malpe with the sun low over the harbour',
    text: 'Walk the stone sea wall at sunset, when the fishing boats come back to the harbour.',
  },
  {
    id: 'temple',
    name: 'Udupi Krishna Temple',
    away: '6 km away',
    photo: 'krishna-pond',
    map: 'Udupi Sri Krishna Matha',
    alt: 'Red-roofed shrine in the middle of the temple pond in Udupi',
    text: 'Founded by Madhvacharya in the 13th century. People see Krishna through a small window with nine openings.',
  },
  {
    id: 'yakshagana',
    name: 'Yakshagana',
    away: 'Evenings, November to May',
    extra: 'yakshagana',
    photo: 'yaksha-stage',
    alt: 'Two Yakshagana performers on stage in painted faces, crowns and red and gold costumes',
    text: 'Dance, music and spoken debate, in towering crowns and painted faces. Some shows still run until dawn.',
  },
  {
    id: 'cooking',
    name: 'Coastal cooking',
    away: 'In our kitchen',
    photo: 'thali',
    link: ['#dining', 'See what we cook'],
    alt: 'South Indian thali with small bowls of curries, curd and rice beside a banana leaf',
    text: 'Grind the coconut, temper the curry leaves, then sit down and eat what you made.',
  },
  {
    id: 'kaup',
    name: 'Kaup lighthouse',
    away: '13 km south of Udupi',
    photo: 'kaup-light',
    map: 'Kaup Lighthouse',
    alt: 'Black and white striped lighthouse on dark rocks above Kaup beach',
    text: 'Built in 1901 on a black rock above the beach, and still guiding boats home.',
  },
  {
    id: 'maravanthe',
    name: 'Maravanthe',
    away: 'About 50 km north',
    photo: 'maravanthe',
    map: 'Maravanthe Beach',
    alt: 'Sunset over the sea at Maravanthe',
    text: 'The highway runs between the sea on one side and the Souparnika river on the other.',
  },
];

const GALLERY = [
  ['shore-dusk', 'Low sun behind palms, reflected in a calm bay', 'The bay at dusk'],
  ['courtyard-1', 'Four-poster bed with white curtains under a thatched roof', 'Courtyard Room'],
  ['fry', 'Masala fry with curry leaves on a banana leaf', 'From the pan'],
  ['pool-day', 'Lap pool with loungers under palms', 'Pool Villa, morning'],
  ['yaksha-face', 'Yakshagana performer painting white patterns on his face', 'Before the show'],
  ['kaup-coast', 'Long curve of sand and boulders seen from above', 'Kaup beach from above'],
  ['sea-2', 'Bathtub facing the sea', 'Sea Room bath'],
  ['house', 'Tiled-roof house at the end of a red garden path', 'The garden path'],
];

const U = 'https://unsplash.com/photos/',
  SA = 'https://creativecommons.org/licenses/by-sa/';
const CREDITS = [
  // what the photo shows, who took it, where it is, licence
  ['Bay at dusk', 'Ahmet Yüksek', U + 'PFswoqHppE0'],
  ['Pool and loungers', 'The Anam', U + 'jetnF4Xv4h8'],
  ['Tiled-roof house', 'Om Surve', U + 'z-oedQUuJms'],
  ['Pool at dusk', 'Amar Hussain', U + 'ZKvi9r4yzQw'],
  ['Garden Room', 'visualsofdana', U + 'T5pL6ciEn-I'],
  ['Outdoor basins', '', U + 'kNeECEeVhpo'],
  ['Bath under a skylight', '', U + 'PibraWHb4h8'],
  ['Courtyard Room', 'Didi Paul', U + 'xchTgSqaoTo'],
  ['Stone-walled bath', '', U + '8_H82qQRj6w'],
  ['Sea Room', 'Shai Pal', U + '56WKMCORs-0'],
  ['Bath with a sea view', 'Meg von Haartman', U + '4k5Qu6XCdoQ'],
  ['Family Suite', 'Doan Anh', U + 'QZEh3SmhaoE'],
  ['Bedroom with patterned tiles', '', U + 'D1qMec6Sjyo'],
  ['Pool Villa', 'Shawn', U + 'A7Z5U6LyacA'],
  ['Bedroom under the rafters', '', U + 'ieIVupp0lpY'],
  ['Flower bath', '', U + '7Q1Jwr5BhgI'],
  ['Restaurant', 'Kate Trysh', U + 'KRXX14JyFaY'],
  ['Idli', 'Shreyak Singh', U + 'gFB1IPmH6RE'],
  ['Thali', '', U + 'gep3f7NQzZY'],
  ['Masala fry', 'Anil Sharma', U + 'KtcA1m0B2pA'],
  ['Udupi temple pond', 'Sindhudweepa Sharma', U + 'flOFzoSMRXw'],
  ['Yakshagana on stage', 'Amrith Shetty', U + 'yxfgsX1rlNM'],
  ['Kaup lighthouse', 'Hemendra Ahuja', U + 'tILxrAivG-U'],
  ['Kaup beach from above, also in the arches', 'Godwyn Fernandes', U + '2R5KsAVGCNE'],
  ['St Mary’s Island', 'Travel & Shit', SA + '2.0/', 'CC BY-SA 2.0, from Wikimedia Commons'],
  ['Malpe sea walk', 'KshitizBathwal', SA + '4.0/', 'CC BY-SA 4.0, from Wikimedia Commons'],
  ['Maravanthe sunset', 'Bharath Badakere', SA + '4.0/', 'CC BY-SA 4.0, from Wikimedia Commons'],
  ['Yakshagana make-up', 'SamrudhKottary', SA + '4.0/', 'CC BY-SA 4.0, from Wikimedia Commons'],
];

// Lets the server read the same rooms and rules.
if (typeof module === 'object') module.exports = { RULES, ROOMS, EXTRAS };
