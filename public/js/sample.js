// A made-up sample family for the demo. 5 people, Ah Ma's 6 chapters and one of Ah Kong's.
// Same shape as the app's data model (00-foundation.md), so no mapping is needed.
import { genOf } from './kin.js';

const P = (id, call, name, zh, born, rel, talkLang, extra = {}) =>
  ({ id, call, name, zh, born, rel, side: '', gen: genOf(rel), talkLang, photos: {}, ...extra });

export function sampleFamily() {
  const ahma = P('p-ahma', 'Ah Ma', 'Tan Siew Lan', '陈秀兰', 1945, 'Grandmother', 'Hokkien', { sample: true });
  const people = [
    ahma,
    P('p-ahkong', 'Ah Kong', 'Lim Ah Kow', '林亚九', 1942, 'Grandfather', 'Hokkien', { sample: true }),
    P('p-papa', 'Papa', 'Lim Wei Ming', '', 1970, 'Father', 'Cantonese and English', { sample: true }),
    P('p-mei', 'Auntie Mei', 'Lim Mei Ling', '', 1972, 'Aunt', 'Mandarin', { sample: true }),
    P('p-you', 'You', 'You', '', 2004, 'You', 'English and Mandarin', { sample: true }),
  ];
  const R = (a, b, kind) => ({ id: 'r-' + a + b + kind, a, b, kind });
  const relations = [R('p-ahkong', 'p-ahma', 'spouse'),
    ...['p-papa', 'p-mei'].flatMap(c => [R('p-ahma', c, 'parent'), R('p-ahkong', c, 'parent')]),
    R('p-papa', 'p-you', 'parent')];
  const C = (id, personId, y, title, place, scene, original, en, ms, summary, who, ask, extra = {}) =>
    ({ id, personId, year: y, approx: false, today: false, title, place, scene, original, en, ms, summary, people: who, ask, toldBy: null, audioUrl: null, createdAt: '2026-01-01T00:00:00.000Z', ...extra });
  const chapters = [
    C('c1', 'p-ahma', 1951, 'The wooden house on stilts', 'Kampung Simee, Ipoh', 'kampung',
      '我们的房子是木头做的。下雨的时候，屋顶叮叮咚咚，好像在唱歌。',
      'Our house was made of wood. When it rained, the zinc roof went ding ding dong, as if it was singing.',
      'Rumah kami diperbuat daripada kayu. Bila hujan, bumbung zink berbunyi ting ting tong, seolah-olah menyanyi.',
      'She grew up in a wooden stilt house in Kampung Simee.', ['Ah Tai', 'Ah Hock'], ['What games did you play with your brothers?', 'Who cooked at home?']),
    C('c2', 'p-ahma', 1955, 'Three kilometres to school', 'SJK(C) Ipoh', 'school',
      '每天早上走路去学校。鞋子破了，就光脚走。',
      'Every morning I walked to school. When my shoes tore, I walked barefoot.',
      'Setiap pagi saya berjalan kaki ke sekolah. Bila kasut koyak, saya berkaki ayam.',
      'She walked to school every day, barefoot when her shoes tore.', ['Ah Hock'], ['Who was your favourite teacher?', 'Did you ever get into trouble?']),
    C('c3', 'p-ahma', 1962, 'Kuih at the morning market', 'Pasar Besar Ipoh', 'stall',
      '一块 kuih 卖五分钱。全部卖完，才可以回家。',
      'One kuih was five cents. I could only go home once everything was sold.',
      'Sebiji kuih lima sen. Saya hanya boleh pulang selepas semuanya habis dijual.',
      'As a teenager she sold kuih at the market until every piece was gone.', ['Ah Tai'], ['Which kuih sold the fastest?', 'What did you do on rainy days?']),
    C('c4', 'p-ahma', 1968, 'Meeting Ah Kong', 'Ipoh', 'shophouse',
      '你阿公每天来买 kuih，买到第三十天，才敢跟我讲话。',
      'Your Ah Kong came to buy kuih every day. Only on the thirtieth day did he dare to speak to me.',
      'Ah Kong kamu datang membeli kuih setiap hari. Hanya pada hari ketiga puluh barulah dia berani bercakap dengan saya.',
      'Ah Kong bought her kuih for thirty days before he dared to talk to her.', ['Ah Kong'], ['What were his first words?', 'What food was at the wedding?']),
    C('c5', 'p-ahma', 1980, 'Two bags and three children', 'Pudu, Kuala Lumpur', 'bus',
      '我们坐巴士来吉隆坡，只带了两个箱子，还有三个孩子。',
      'We came to Kuala Lumpur by bus, with only two bags and three children.',
      'Kami datang ke Kuala Lumpur dengan bas, membawa dua beg dan tiga orang anak sahaja.',
      'The family moved to KL by bus with two bags and three children.', ['Ah Kong', 'Papa', 'Auntie Mei'], ['Where did you live first?', 'What surprised you about KL?']),
    C('c6', 'p-ahma', null, 'What she wants us to remember', 'Cheras, Kuala Lumpur', 'today',
      '做人要勤劳，也要懂得感恩。',
      'Work hard, and never forget to be grateful.',
      'Rajin bekerja, dan jangan lupa bersyukur.',
      'Her one piece of advice: work hard and be grateful.', ['Papa', 'Auntie Mei', 'You'], ['What are you most proud of?', 'What do you wish you had done?'], { today: true }),
    C('k1', 'p-ahkong', 1968, 'Thirty days of kuih', 'Pasar Besar Ipoh', 'stall',
      '我每天去买 kuih，其实不是要吃，是要看她。',
      'I went to buy kuih every day. It was never about the kuih; it was to see her.',
      'Saya beli kuih setiap hari. Bukan sebab kuih, tapi sebab mahu tengok dia.',
      'Ah Kong admits the thirty days of kuih were only ever an excuse to see Ah Ma.', ['Ah Ma'], ['What did you finally say to her?']),
  ];
  return {
    family: { id: 'sample-family', name: 'The Lim family', meId: 'p-you', sample: true },
    people, relations, chapters,
  };
}
