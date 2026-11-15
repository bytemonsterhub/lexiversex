/**
 * 生成内置听力包：把公版对话 + 原创理解题组装成内容包。
 *
 * 语料来自美国国务院 ShareAmerica「Everyday Conversations」系列
 * （美国政府作品、公有领域，原页面允许教育及商业用途再版）；
 * 题干、选项、解析均由本项目原创，不使用任何真题。
 *
 * 用法：node tools/build-listening-packs.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '_probe', 'manifest.json'), 'utf8'))
const audioIdx = JSON.parse(fs.readFileSync(path.join(ROOT, '_probe', 'audio-index.json'), 'utf8'))

const LIC =
  '对话与录音：美国国务院 ShareAmerica「Everyday Conversations」系列（公有领域，原页面许可教育及商业用途再版，署名 share.america.gov）。题目、选项与解析：本项目原创。'

/** 段落里的英文标点前常有多余空格，统一清掉 */
const tidy = (s) => s.replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim()

function buildPack({ id, title, subtitle, level, station, minutes, items }) {
  const passages = []
  const questions = []

  items.forEach((item, i) => {
    const src = manifest.find((p) => p.slug === `everyday-conversations-${item.slug}`)
    if (!src) throw new Error(`manifest 里没有 ${item.slug}`)
    const audio = audioIdx.find((a) => a.name === item.slug.replace(/-audio(-\d)?$/, ''))
    if (!audio) throw new Error(`音频索引里没有 ${item.slug}`)

    const pid = `l${i + 1}`
    passages.push({
      id: pid,
      kind: 'dialog',
      title: item.cnTitle,
      blocks: src.dialog.map((l) => ({ speaker: l.speaker, text: tidy(l.text) })),
      audio: audio.file,
      questionIds: item.questions.map((_, k) => `${pid}-q${k + 1}`)
    })

    item.questions.forEach((q, k) => {
      questions.push({
        id: `${pid}-q${k + 1}`,
        kind: 'single',
        stem: q.stem,
        options: q.options.map((text, oi) => ({ key: 'ABCD'[oi], text })),
        answer: 'ABCD'[q.answer],
        explain: q.explain,
        difficulty: q.difficulty ?? 3,
        skill: 'listening',
        tags: [item.tag]
      })
    })
  })

  return {
    id,
    title,
    subtitle,
    level,
    topic: '听力',
    skills: ['listening'],
    station,
    estimatedMinutes: minutes,
    passages,
    questions,
    meta: {
      author: 'LexiVerse X',
      license: '对话与录音为美国政府作品（公有领域）；题目原创',
      version: '1.0',
      createdAt: '2026-11-13T00:00:00.000Z',
      provenance: LIC
    }
  }
}

// ---------------------------------------------------------------------------
// 卷一：校园生活
// ---------------------------------------------------------------------------
const campus = buildPack({
  id: 'listen-campus-1',
  title: '听力 · 校园生活八段',
  subtitle: '入学第一学期：想家、选课、申请与志愿活动',
  level: 'B1',
  station: 'cet4',
  minutes: 22,
  items: [
    {
      slug: 'are-you-homesick-audio-2',
      cnTitle: 'Long conversation 1: Are you homesick?',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why does Jana seem a little down?',
          options: [
            'She failed an important exam.',
            'She misses her family and her home language.',
            'She had an argument with her roommate.',
            'She is worried about paying her tuition.'
          ],
          answer: 1,
          explain: 'Jana 自己说 “Sometimes I get a little homesick and miss my family and my language”，想家与想念母语是她情绪低落的直接原因。'
        },
        {
          stem: 'How does Peter keep in touch with his first language?',
          options: [
            'He reads newspapers from his home country every day.',
            'He calls his parents before each exam.',
            'He meets people who speak the same language every couple of weeks.',
            'He takes a weekly class in his first language.'
          ],
          answer: 2,
          explain: 'Peter 说 “We get together every couple of weeks to talk”，即定期与说同一种语言的人聚会，而不是每天读报或上课。'
        },
        {
          stem: 'What does Peter mean by saying “Nonsense!”?',
          options: [
            'He thinks Jana is joking about her English level.',
            'He disagrees that not speaking English all the time is a failure.',
            'He does not understand what Jana is talking about.',
            'He thinks Jana should stop worrying about her grades.'
          ],
          answer: 1,
          explain: 'Jana 担心“不一直说英语就是失败”，Peter 用 “Nonsense!” 直接否定这个想法，并补充“所有语言都是我们身份的一部分”。这是态度题，要听出否定语气。'
        }
      ]
    },
    {
      slug: 'taking-study-break-audio',
      cnTitle: 'Long conversation 2: Taking a study break',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why is the trip to the pumpkin patch special for Lucía?',
          options: [
            'She has never been to a pumpkin patch before.',
            'She is going there to buy a gift for her host family.',
            'She has to write a report about it for her history class.',
            'She wants to meet her classmates there.'
          ],
          answer: 0,
          explain: 'Lucía 一开头就说 “I’ve never been to a pumpkin patch before”，这是她认为这次休息难得的原因。注意她同时提到 history exam 只是为了抱怨，并不是目的。'
        },
        {
          stem: 'What will they buy at the general store on the way back?',
          options: [
            'Pumpkins and carving tools.',
            'Textbooks for the coming exam.',
            'Seasonal treats such as candy apples and pumpkin pie.',
            'Tickets for a fall festival.'
          ],
          answer: 2,
          explain: 'Ajay 说店里有 “seasonal treats like candy apples and pumpkin pie”，Lucía 立刻表示正需要一点糖分再回去学习。'
        },
        {
          stem: 'What can be inferred about candy corn from the conversation?',
          options: [
            'It is sold all year round but tastes better in autumn.',
            'It is only available around this time of year.',
            'It is healthier than candy apples.',
            'It is Lucía’s favourite candy from home.'
          ],
          answer: 1,
          explain: 'Ajay 说 candy corn “is only sold around this time of year”，即季节限定；并没有说它更健康，也不是 Lucía 家乡的糖果。'
        }
      ]
    },
    {
      slug: 'college-interview',
      cnTitle: 'Long conversation 3: The college interview',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why is Ajay asking Lucía about college interviews?',
          options: [
            'He is preparing for his own interview next week.',
            'His cousin is applying to colleges in the U.S. and will have interviews.',
            'He wants to become an interviewer at his college.',
            'He is writing an article about the admission process.'
          ],
          answer: 1,
          explain: 'Ajay 说表弟 “is starting to set up interviews with a few colleges”，所以他想给表弟一些面试建议。'
        },
        {
          stem: 'How did Lucía prepare for her college interview?',
          options: [
            'She asked a teacher to write her a reference letter.',
            'She watched videos of successful interviews.',
            'She practised a lot beforehand.',
            'She talked to former interviewers at the college.'
          ],
          answer: 2,
          explain: 'Lucía 说 “I practiced a lot beforehand though”，并建议表弟找人做角色扮演练习。'
        },
        {
          stem: 'According to Lucía, what is the most important thing during the interview?',
          options: [
            'Dressing in the latest fashion.',
            'Preparing a list of questions about the college.',
            'Being yourself instead of guessing what the interviewer wants.',
            'Mentioning every award you have won.'
          ],
          answer: 2,
          explain: 'Lucía 强调 “Most importantly, tell him to be himself”，不要只回答“认为面试官想听的答案”。dress appropriately 是次要建议。'
        }
      ]
    },
    {
      slug: 'writing-college-essay',
      cnTitle: 'Long conversation 4: Writing a college essay',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why did Akinyi want to meet Ajay?',
          options: [
            'She needs help with her own business essay.',
            'She wants advice for her cousin who is applying to college.',
            'She is writing a story about Ajay for the school paper.',
            'She wants to join the journalism programme.'
          ],
          answer: 1,
          explain: 'Akinyi 说 “Is this for your cousin who’s applying to college”，确认她是在为表妹收集写作建议。'
        },
        {
          stem: 'What does Ajay say can happen if you try to write perfectly the first time?',
          options: [
            'You may end up with writer’s block.',
            'You may forget the deadline.',
            'You may copy someone else’s ideas.',
            'You may write an essay that is too short.'
          ],
          answer: 0,
          explain: 'Ajay 说 “if she pressures herself to write perfectly the first time, she might end up with bad writer’s block”，即容易卡住写不出来。'
        },
        {
          stem: 'What kind of writing does Ajay recommend?',
          options: [
            'Long essays full of descriptive language.',
            'Concise writing that avoids rambling.',
            'Formal writing with many technical terms.',
            'Creative writing with a surprising ending.'
          ],
          answer: 1,
          explain: 'Ajay 建议 “be concise”，不要 ramble on，也避免 purple prose（堆砌辞藻），这些都指向简洁。'
        }
      ]
    },
    {
      slug: 'apply-to-u-s-college-audio',
      cnTitle: 'Long conversation 5: Applying to U.S. colleges',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why is Akinyi stressed out?',
          options: [
            'She has a paper due and her cousin’s family keeps asking about applications.',
            'She lost her passport and cannot apply for a visa.',
            'She missed the deadline for her favourite college.',
            'She has to take the SAT again next month.'
          ],
          answer: 0,
          explain: 'Akinyi 说 “I have a huge paper due … plus my cousin wants to apply to college in the U.S., and her family is asking me all about the application process”，两件事叠加。'
        },
        {
          stem: 'According to Jana, which parts of the application are the worst?',
          options: [
            'The application form and the fees.',
            'The recommendation letters and the interview.',
            'The college essay and the standardized tests.',
            'Choosing a major and finding housing.'
          ],
          answer: 2,
          explain: 'Jana 说 “It’s the college essay and standardized tests that are awful”。'
        },
        {
          stem: 'What is the advantage of the Common App mentioned by Lucía?',
          options: [
            'It allows students to apply to many colleges at once and saves time.',
            'It waives the application fees for international students.',
            'It guarantees an interview with every college.',
            'It replaces the TOEFL for some applicants.'
          ],
          answer: 0,
          explain: 'Lucía 说 “don’t forget to mention the Common App. That can save a lot of time”，它是一个统一申请平台，能省时间。'
        }
      ]
    },
    {
      slug: 'tell-internship',
      cnTitle: 'Long conversation 6: Tell me about your internship',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why can’t Akinyi go to the movie?',
          options: [
            'She has to work on a project for her virtual internship.',
            'She has a class that starts at eight.',
            'She is meeting her cousin at the airport.',
            'She does not like the movie Lucía chose.'
          ],
          answer: 0,
          explain: 'Akinyi 说 “I have work to do for my virtual internship”，这是她拒绝看电影的原因。'
        },
        {
          stem: 'What does the company Akinyi works with do?',
          options: [
            'It sells electricity to rural families.',
            'It creates and donates clean cookstoves.',
            'It builds solar panels for schools.',
            'It provides free cooking classes.'
          ],
          answer: 1,
          explain: 'Akinyi 说 “They create and donate clean cookstoves”，她负责的是营销活动。'
        },
        {
          stem: 'Why are traditional cookstoves harmful according to Akinyi?',
          options: [
            'They are expensive to repair.',
            'They use too much electricity.',
            'Their smoke contains pollutants and they emit black carbon.',
            'They are made of materials that cannot be recycled.'
          ],
          answer: 2,
          explain: 'Akinyi 说烟雾 “contains hazardous pollutants and causes health problems”，同时是 “a source of black carbon emissions”。两层危害都要听到。'
        }
      ]
    },
    {
      slug: 'lets-volunteer',
      cnTitle: 'Long conversation 7: Thanks for volunteering',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why are Lucía, Ajay and Jana absent?',
          options: [
            'They are helping Lucía with a big midterm project.',
            'They are visiting the children’s hospital.',
            'They have gone to a farm to buy pumpkins.',
            'They forgot about the meeting.'
          ],
          answer: 0,
          explain: 'Akinyi 说 “Ajay and Jana are helping Lucía with a huge midterm project for one of her classes”。'
        },
        {
          stem: 'What is a fall festival?',
          options: [
            'A school exam held at the end of autumn.',
            'An outdoor fair with food, music and games for children.',
            'A competition to grow the largest pumpkin.',
            'A concert organized by the children’s hospital.'
          ],
          answer: 1,
          explain: 'Peter 解释 “A fall festival is like an outdoor fair with a fall theme. There’s food and music, as well as games for children”。'
        },
        {
          stem: 'What does Peter say will happen if people cannot find their way out of the corn maze?',
          options: [
            'They will have to wait until the festival closes.',
            'Someone will come and help them.',
            'They can call a phone number on the map.',
            'They will be led out by the children.'
          ],
          answer: 1,
          explain: 'Akinyi 问迷路怎么办，Peter 答 “There are people who will help you. You won’t be stuck in the maze forever”。'
        }
      ]
    },
    {
      slug: 'cultural-communities',
      cnTitle: 'Long conversation 8: Communities in the U.S.',
      tag: '对话理解',
      questions: [
        {
          stem: 'What event are the speakers planning to attend?',
          options: [
            'A dinner at an Ethiopian restaurant.',
            'An event about diasporas at the Campus Center.',
            'A meeting for exchange students in their dorm.',
            'A lecture on American multicultural history.'
          ],
          answer: 1,
          explain: 'Lucía 一开头说 “we’re going to an event about diasporas at the Campus Center tonight at 8”。餐厅是后面提到的另一个计划。'
        },
        {
          stem: 'Why does Ajay want to go to the event?',
          options: [
            'He has an assignment to write about a diaspora community.',
            'He is organizing the event with his professor.',
            'He wants to meet Kayla there.',
            'He is looking for a part-time job at the restaurant.'
          ],
          answer: 0,
          explain: 'Ajay 说 “I have an assignment for one of my classes. I need to choose and write about a diaspora community in the U.S.”，所以想去找背景资料。'
        },
        {
          stem: 'Why does Lucía suggest talking with Kayla?',
          options: [
            'Kayla is organizing the event.',
            'Kayla’s family belongs to the Ethiopian diaspora and owns a restaurant downtown.',
            'Kayla has written several articles about diasporas.',
            'Kayla is from the same country as Ajay.'
          ],
          answer: 1,
          explain: 'Lucía 说 “Her family is part of the Ethiopian diaspora, and they own a really popular restaurant downtown”。'
        }
      ]
    }
  ]
})

// ---------------------------------------------------------------------------
// 卷二：日常场景
// ---------------------------------------------------------------------------
const daily = buildPack({
  id: 'listen-daily-2',
  title: '听力 · 日常场景八段',
  subtitle: '校园之外：吃饭、问路、租房、天气与环保',
  level: 'B1',
  station: 'cet4',
  minutes: 22,
  items: [
    {
      slug: 'weather',
      cnTitle: 'Long conversation 1: Talking about the weather',
      tag: '对话理解',
      questions: [
        {
          stem: 'What made Lee worried in his class yesterday?',
          options: [
            'A lecture about the melting permafrost and global warming.',
            'A report about the coldest winter in decades.',
            'A discussion about the price of heating.',
            'A film about animals in the Arctic.'
          ],
          answer: 0,
          explain: 'Lee 说 “One of my classes yesterday got me freaked out about global warming”，随后说明课上在讲北极永久冻土融化。'
        },
        {
          stem: 'How does the feedback loop work according to the conversation?',
          options: [
            'Warmer weather makes people use more energy, which raises temperatures.',
            'Melting permafrost releases gases that raise temperatures, which melts more permafrost.',
            'More rain leads to more plants, which absorb less carbon dioxide.',
            'Cold weather slows down microbes, so less carbon is released.'
          ],
          answer: 1,
          explain: '四人一起把循环补完整：冻土融化 → 微生物释放二氧化碳和甲烷 → 气温上升 → 更多冻土融化，如此反复。'
        },
        {
          stem: 'What does Lee suggest as a way to slow the cycle?',
          options: [
            'Moving to a colder country.',
            'Stopping all scientific research on the Arctic.',
            'Reducing carbon dioxide emissions by using less and cleaner energy.',
            'Waiting for the government to solve the problem.'
          ],
          answer: 2,
          explain: 'Lee 说 “Reduce our carbon dioxide emissions”，具体是少用能源、改用太阳能风能、少开车。'
        }
      ]
    },
    {
      slug: 'healthy-eating',
      cnTitle: 'Long conversation 2: Healthy eating',
      tag: '对话理解',
      questions: [
        {
          stem: 'What is the “freshman 15” that Jana mentions?',
          options: [
            'Fifteen minutes of exercise every freshman must do.',
            'The fifteen meals served in the dining hall each week.',
            'The weight first-year students are said to gain.',
            'A fifteen-day orientation programme.'
          ],
          answer: 2,
          explain: '“freshman 15” 是英语里形容大一新生容易长胖的说法，Jana 用 “the dreaded freshman 15” 表达担心。'
        },
        {
          stem: 'Why does Ajay say he often gets hungry?',
          options: [
            'He skips breakfast every morning.',
            'He stays up all night studying.',
            'He trains with the school team.',
            'He does not like the food in the dining hall.'
          ],
          answer: 1,
          explain: 'Ajay 说 “I get hungry when I stay up all night studying”，熬夜学习让他更容易饿。'
        },
        {
          stem: 'What does Lucía say keeps her motivated to exercise?',
          options: [
            'A phone app that counts her steps.',
            'Her teammates, who encourage one another.',
            'A weekly race against her classmates.',
            'Her coach, who checks on her every day.'
          ],
          answer: 1,
          explain: 'Lucía 说 “I have my teammates. We help one another stay motivated”，所以 Ajay 才想到要找跑步伙伴。'
        }
      ]
    },
    {
      slug: 'lets-go-restaurant-audio',
      cnTitle: 'Long conversation 3: At an Ethiopian restaurant',
      tag: '对话理解',
      questions: [
        {
          stem: 'Who cooked the food they are eating?',
          options: [
            'Kayla herself.',
            'A professional chef at the restaurant.',
            'Kayla’s grandmother.',
            'Ajay’s host family.'
          ],
          answer: 2,
          explain: 'Kayla 说 “My grandmother cooks all of the food, and it’s the best Ethiopian food in the city”。'
        },
        {
          stem: 'Why does Kayla say she is “biased”?',
          options: [
            'She has not tried other Ethiopian restaurants.',
            'The food is cooked by her grandmother, so she may not be objective.',
            'She works at the restaurant as a waitress.',
            'She grew up outside the city.'
          ],
          answer: 1,
          explain: '“biased” 指有偏见；Kayla 自己也承认因为是她祖母做的菜，评价未必客观。这是一道词义推断题。'
        },
        {
          stem: 'What do they plan to do next week?',
          options: [
            'Cook Ethiopian food at Kayla’s home.',
            'Try a restaurant serving food from one of their home countries.',
            'Visit another museum together.',
            'Invite Kayla to the dining hall.'
          ],
          answer: 1,
          explain: 'Ajay 提议 “next week we try a different restaurant? One that serves food from one of our home countries”。'
        }
      ]
    },
    {
      slug: 'drinking-water',
      cnTitle: 'Long conversation 4: The filter straw',
      tag: '对话理解',
      questions: [
        {
          stem: 'What is the straw Akinyi is holding?',
          options: [
            'A reusable drinking straw made of metal.',
            'A portable water purifier.',
            'A device that measures water temperature.',
            'A sample product from a chemistry class.'
          ],
          answer: 1,
          explain: 'Akinyi 说 “this straw is a portable water purifier”，它解决的是缺水地区的饮水安全问题。'
        },
        {
          stem: 'How does a lack of clean water affect education?',
          options: [
            'Students may get sick and miss school.',
            'Schools cannot afford to build labs.',
            'Teachers refuse to work in those areas.',
            'Students have to walk further to buy books.'
          ],
          answer: 0,
          explain: 'Akinyi 说 “students might get sick from drinking unsafe water and miss school”，这是教育与净水之间的直接联系。'
        },
        {
          stem: 'What is inside the filter straw?',
          options: [
            'Salt and paper filters.',
            'Iodine, charcoal and filters.',
            'Sand, stones and cotton.',
            'Silver particles only.'
          ],
          answer: 1,
          explain: 'Akinyi 说 “The straws have iodine, charcoal and filters”，它们共同减少有害颗粒并去除细菌，可用一年。'
        }
      ]
    },
    {
      slug: 'want-win-car',
      cnTitle: 'Long conversation 5: Win a car',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why did Lee bring Jana to the parking lot?',
          options: [
            'To help him move some equipment.',
            'To show her an electric car.',
            'To meet a professor from his department.',
            'To buy a raffle ticket before class.'
          ],
          answer: 1,
          explain: 'Lee 让她闭眼再睁开“Check it out”，展示的是 “The best electric car on the market”。'
        },
        {
          stem: 'Why is the car parked there?',
          options: [
            'It belongs to a student who won it last year.',
            'The department is holding an event and the car is a raffle prize.',
            'It is being tested by the environmental science department.',
            'It is for sale at a discount.'
          ],
          answer: 1,
          explain: 'Lee 说全系在办活动提高人们对节能的兴趣，并说 “an alum donated the car as a raffle prize”。'
        },
        {
          stem: 'What does Jana decide to do at the end?',
          options: [
            'Buy a raffle ticket at the event.',
            'Ask her parents for money to buy the car.',
            'Join the environmental science department.',
            'Write an article about the event.'
          ],
          answer: 0,
          explain: 'Jana 说 “I’m definitely going to come and buy a raffle ticket”，说明她被这个活动打动了。'
        }
      ]
    },
    {
      slug: 'how-do-i-get-to',
      cnTitle: 'Long conversation 6: How do I get to …?',
      tag: '对话理解',
      questions: [
        {
          stem: 'Where does Jana want to go first?',
          options: [
            'The Burton Conference Hall.',
            'The Campus Center.',
            'The library.',
            'The student center.'
          ],
          answer: 1,
          explain: 'Jana 开口就问 “Do you know how to get to the Campus Center”，会议厅是她接着问的第二个地点。'
        },
        {
          stem: 'What does Lucía say about the Burton Conference Hall?',
          options: [
            'It is closed for renovation.',
            'She is not exactly sure where it is.',
            'It is in a separate building across campus.',
            'It is on the left of the big brick building.'
          ],
          answer: 1,
          explain: 'Lucía 说 “I’m not exactly sure”，但补充她和室友正要去那里，可以一起走。'
        },
        {
          stem: 'What do we learn about Lucía and Akinyi?',
          options: [
            'They are exchange students for the fall semester.',
            'They are tour guides for new students.',
            'They work at the Burton Conference Hall.',
            'They are Jana’s roommates.'
          ],
          answer: 0,
          explain: 'Lucía 自我介绍时说 “We’re exchange students for the fall semester”，Jana 也说自己同样是交换生。'
        }
      ]
    },
    {
      slug: 'winter-activities-audio',
      cnTitle: 'Long conversation 7: Winter activities',
      tag: '对话理解',
      questions: [
        {
          stem: 'What is Lee’s favourite place on campus?',
          options: [
            'The ice-skating rink.',
            'The fireplace in the student center.',
            'The hill behind the student center.',
            'The coffee shop near his dorm.'
          ],
          answer: 1,
          explain: 'Lee 说 “My favorite place now may be the fireplace in the student center”，Peter 还打趣那是他午睡的地方。'
        },
        {
          stem: 'What does Ajay suggest they do?',
          options: [
            'Stay inside and study together.',
            'Go ice skating or snowboarding.',
            'Build a snowman behind the student center.',
            'Take a trip to a warmer city.'
          ],
          answer: 1,
          explain: 'Ajay 说 “let’s all go ice skating or snowboarding”。'
        },
        {
          stem: 'What does Peter point out as an easy option?',
          options: [
            'Sledding on a hill behind the student center.',
            'Renting skates at the gym.',
            'Watching winter sports on television.',
            'Borrowing a snowboard from the department.'
          ],
          answer: 0,
          explain: 'Peter 说 “It would be easy to go sledding. There’s a great hill behind the student center”。'
        }
      ]
    },
    {
      slug: 'holidays-in-u-s-audio',
      cnTitle: 'Long conversation 8: Holiday season in the U.S.',
      tag: '对话理解',
      questions: [
        {
          stem: 'What is Lucía looking forward to?',
          options: [
            'Finishing her finals and flying home.',
            'Spending the break with Alan’s family.',
            'Cooking a holiday meal for her friends.',
            'Attending a New Year’s party on campus.'
          ],
          answer: 0,
          explain: 'Lucía 说 “I can’t wait for finals to be over! In another week, I’ll be flying back home”。'
        },
        {
          stem: 'Why does Alan’s family celebrate both Hanukkah and Christmas?',
          options: [
            'They live in a neighbourhood with two communities.',
            'His father is Jewish and his mother is Christian.',
            'They are studying different religions at school.',
            'They have relatives in two countries.'
          ],
          answer: 1,
          explain: 'Ajay 说 “Alan’s dad is Jewish, and his mom is Christian, so they celebrate both”。'
        },
        {
          stem: 'What is the third holiday Ajay will spend with Alan’s family?',
          options: [
            'Thanksgiving.',
            'New Year’s Day.',
            'Easter.',
            'The Fourth of July.'
          ],
          answer: 1,
          explain: 'Lucía 追问第三个节日，Ajay 答 “New Year’s Day”，届时全家团聚，Alan 的妈妈还会下厨。'
        }
      ]
    }
  ]
})

// ---------------------------------------------------------------------------
// 卷三：文化旅行
// ---------------------------------------------------------------------------
const culture = buildPack({
  id: 'listen-culture-3',
  title: '听力 · 文化旅行八段',
  subtitle: '博物馆、球赛、手工艺与节日',
  level: 'B2',
  station: 'cet6',
  minutes: 24,
  items: [
    {
      slug: 'lets-go-to-museum',
      cnTitle: 'Long conversation 1: Let’s go to a museum',
      tag: '对话理解',
      questions: [
        {
          stem: 'What kind of collection does the museum have?',
          options: [
            'Modern paintings by American artists.',
            'Artifacts from indigenous cultures around the world.',
            'Ancient coins from European empires.',
            'Tools used in traditional glassblowing.'
          ],
          answer: 1,
          explain: 'Jana 说 “This museum has a large collection of artifacts from indigenous cultures around the world”。'
        },
        {
          stem: 'Why does Jana know so much about ancient civilizations?',
          options: [
            'She took several history courses last year.',
            'Her father is an anthropologist.',
            'She works part-time at the museum.',
            'She is writing a paper on ancient tools.'
          ],
          answer: 1,
          explain: 'Jana 说 “My father is an anthropologist, so I grew up learning about ancient civilizations from him”。'
        },
        {
          stem: 'How does Jana describe her attitude toward her own field of study?',
          options: [
            'She regrets choosing engineering.',
            'She is an engineer at heart, though other subjects interest her.',
            'She plans to change her major to anthropology.',
            'She studies engineering only to please her parents.'
          ],
          answer: 1,
          explain: 'Jana 说 “although this sort of stuff interests me, I’m an engineer at heart”，兴趣与专业并不矛盾。'
        }
      ]
    },
    {
      slug: 'going-soccer-game-audio',
      cnTitle: 'Long conversation 2: Going to a soccer game',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why does Lucía now call the sport “soccer”?',
          options: [
            'She has started playing on a team.',
            'Her professor asked the class to use American terms.',
            'She has forgotten the word “football”.',
            'Jana and Ajay convinced her it was wrong.'
          ],
          answer: 0,
          explain: 'Lucía 说 “that was before I made the team”，进了球队之后才改口叫 soccer，并用 “When in Rome…” 自嘲入乡随俗。'
        },
        {
          stem: 'What does Ajay say about the game he went to last week?',
          options: [
            'It was boring because nobody scored.',
            'It was pretty intense.',
            'It was cancelled because of rain.',
            'It was his first soccer game ever.'
          ],
          answer: 1,
          explain: 'Ajay 说 “I went to a game last week. It was pretty intense”。'
        },
        {
          stem: 'What will happen after the game?',
          options: [
            'The team will have a training session.',
            'They will have a bonfire party.',
            'They will watch a film at Jana’s dorm.',
            'They will go to a restaurant downtown.'
          ],
          answer: 1,
          explain: 'Lucía 说 “after the game, we’re having a bonfire party”，并邀请两人一起来。'
        }
      ]
    },
    {
      slug: 'take-class-learn-culture-audio',
      cnTitle: 'Long conversation 3: Take a class, learn a culture',
      tag: '对话理解',
      questions: [
        {
          stem: 'What is the misshapen vase?',
          options: [
            'A gift Jana bought at a market.',
            'The first vase Jana made in her glassblowing class.',
            'An artifact borrowed from the museum.',
            'A project Jana made for her engineering course.'
          ],
          answer: 1,
          explain: 'Jana 说 “That’s the first vase I made in my glassblowing class”，形状不好看正因为是第一次做。'
        },
        {
          stem: 'Why is Jana taking the glassblowing class?',
          options: [
            'It is required for her major.',
            'She needs extra credits to graduate.',
            'She is interested in culture and traditional crafts, not for credit.',
            'Her father asked her to learn a craft.'
          ],
          answer: 2,
          explain: 'Jana 明确说 “Not for credit. I’m taking it because I’m interested in culture and traditional crafts”。'
        },
        {
          stem: 'How does Jana view her glassblowing?',
          options: [
            'As a way to earn money after graduation.',
            'As a way to help preserve the country’s cultural heritage.',
            'As a break from her engineering studies.',
            'As a family tradition she must continue.'
          ],
          answer: 1,
          explain: 'Jana 说 “I like to think I am helping to preserve the cultural heritage of the country”。'
        }
      ]
    },
    {
      slug: 'christmas-traditions',
      cnTitle: 'Long conversation 4: Christmas traditions',
      tag: '对话理解',
      questions: [
        {
          stem: 'What is an Advent calendar according to Peter?',
          options: [
            'A calendar that counts down the days to New Year.',
            'A card with a door for each day in December, often hiding chocolate.',
            'A list of presents the family plans to buy.',
            'A chart showing the dates of Christmas markets.'
          ],
          answer: 1,
          explain: 'Peter 说它像一张大卡片，12 月每天开一扇小门，他家买的是门后有巧克力的那种。'
        },
        {
          stem: 'What can people do at a Christmas market?',
          options: [
            'Buy food, drinks and local crafts in the town squares.',
            'Watch a Christmas parade every evening.',
            'Rent a Christmas tree for the holiday.',
            'Take part in a chocolate-making contest.'
          ],
          answer: 0,
          explain: 'Peter 说 “In the local squares, there’s a market that sells food, drinks and local crafts”。'
        },
        {
          stem: 'How is Peter’s family tradition different from the usual U.S. custom?',
          options: [
            'They do not celebrate Christmas at all.',
            'They open presents on Christmas Eve instead of Christmas Day.',
            'They give presents only to children.',
            'They have their main meal on New Year’s Day.'
          ],
          answer: 1,
          explain: 'Peter 说 “One different tradition is that we open presents on Christmas Eve. In the U.S., people usually open presents on Christmas”。'
        }
      ]
    },
    {
      slug: 'about-ocean',
      cnTitle: 'Long conversation 5: Teaching young learners about the ocean',
      tag: '对话理解',
      questions: [
        {
          stem: 'What does Peter want to do after the lecture?',
          options: [
            'Write an article for a science magazine.',
            'Make a lesson plan about ocean acidification for young learners.',
            'Organize another lecture for the department.',
            'Start a research project on corals.'
          ],
          answer: 1,
          explain: 'Peter 说 “I want to make a lesson plan about this topic for young learners”。'
        },
        {
          stem: 'Why does Lee think the topic is difficult?',
          options: [
            'The lecture was too short to cover it.',
            'Ocean acidification is not easy to simplify for children.',
            'There is no research on the topic yet.',
            'Children are not interested in the ocean.'
          ],
          answer: 1,
          explain: 'Lee 说 “Ocean acidification isn’t an easy topic to simplify for kids”。'
        },
        {
          stem: 'How does Peter explain the harm caused by ocean acidification?',
          options: [
            'Warmer water makes fish migrate to other oceans.',
            'Increased carbon dioxide changes the chemistry of the water and harms the marine ecosystem.',
            'Plastic waste blocks sunlight from reaching corals.',
            'Ships disturb the animals living near the coast.'
          ],
          answer: 1,
          explain: 'Peter 说二氧化碳增加改变了水的化学结构，“that can have a bad effect on the marine ecosystem”，具体是伤害珊瑚、蟹、蛤和鱼。'
        }
      ]
    },
    {
      slug: 'diamonds-in-arkansas',
      cnTitle: 'Long conversation 6: Find diamonds in a park',
      tag: '对话理解',
      questions: [
        {
          stem: 'How many diamonds have visitors found in the park since it opened?',
          options: [
            'About 3,000.',
            'More than 30,000.',
            'Around 45,000.',
            'Exactly 100 million.'
          ],
          answer: 1,
          explain: 'Paul 说公园开了 45 年（“opened 45 years ago”是时间，不是数量），期间游客找到 “more than 30,000 diamonds”。'
        },
        {
          stem: 'What does “finders keepers” mean in this conversation?',
          options: [
            'Visitors must sell what they find to the park.',
            'Visitors can keep the diamonds they find.',
            'Only the first person to arrive may search.',
            'The park keeps half of every diamond found.'
          ],
          answer: 1,
          explain: 'Claudine 问要不要上交，Paul 答 “No, it’s finders keepers”，即谁找到归谁。'
        },
        {
          stem: 'Why are there diamonds in the park?',
          options: [
            'A river carried them from the mountains.',
            'A volcanic eruption brought rocks and minerals to the surface long ago.',
            'Workers buried them there to attract tourists.',
            'They were left behind by an old diamond mine.'
          ],
          answer: 1,
          explain: 'Gina 解释大约一亿年前的火山喷发把岩石和矿物带到地表，侵蚀去掉土壤后较重的钻石留了下来。'
        }
      ]
    },
    {
      slug: 'thanksgiving-u-s-audio',
      cnTitle: 'Long conversation 7: Thanksgiving in the U.S.',
      tag: '对话理解',
      questions: [
        {
          stem: 'Who invited the speakers for Thanksgiving?',
          options: [
            'Professor Palmer.',
            'Alan’s mother.',
            'Their host family.',
            'A classmate from the dining hall.'
          ],
          answer: 0,
          explain: 'Jana 说 “It was so nice of Professor Palmer to invite us all over for Thanksgiving”。'
        },
        {
          stem: 'What food does Dr. Palmer plan to serve?',
          options: [
            'Only pies and coffee.',
            'A turkey with all the trimmings and three kinds of pie.',
            'A traditional dish from each student’s country.',
            'Seafood and salads.'
          ],
          answer: 1,
          explain: 'Lucía 说 “he was planning to have a turkey with all the trimmings and three kinds of pie”。要注意 “trimmings” 指配菜。'
        },
        {
          stem: 'What does Jana suggest at the end of the conversation?',
          options: [
            'They should buy a gift for the professor.',
            'They should leave now so as not to be late.',
            'They should bring a dish of their own.',
            'They should invite more friends to join.'
          ],
          answer: 1,
          explain: 'Jana 说 “we’d better get a move on if we’re going to get there on time”，get a move on 意为赶快。'
        }
      ]
    },
    {
      slug: 'business-of-seafood',
      cnTitle: 'Long conversation 8: The business of seafood',
      tag: '对话理解',
      questions: [
        {
          stem: 'Why is Akinyi interested in sustainable fishing?',
          options: [
            'She plans to work for a fishing company.',
            'Marine life in her country is being destroyed by unsustainable fishing.',
            'She is writing a report for her economics class.',
            'Her family owns a seafood restaurant.'
          ],
          answer: 1,
          explain: 'Akinyi 说 “marine life in my country is being destroyed because of unsustainable fishing”，这解释了她这个商科生为什么关心。'
        },
        {
          stem: 'What does Akinyi believe can make a difference?',
          options: [
            'Government bans on all fishing.',
            'Consumers choosing to buy only sustainable seafood.',
            'Scientists developing new fishing methods.',
            'Restaurants raising their prices.'
          ],
          answer: 1,
          explain: 'Akinyi 说 “People can choose to buy only sustainable seafood. Consumer demand makes a difference!”。'
        },
        {
          stem: 'What does Akinyi mean by saying business, environment, food and health are all connected?',
          options: [
            'Businesses should ignore environmental problems.',
            'These areas affect one another and must be considered together.',
            'Only the food industry needs to protect the ocean.',
            'Health problems are caused mainly by seafood.'
          ],
          answer: 1,
          explain: 'Akinyi 强调各领域相互关联，Lee 也认同“要把这些放在一起考虑”，否则海洋生态会持续被破坏。'
        }
      ]
    }
  ]
})

const OUT = path.join(ROOT, 'builtin', 'content')
for (const pack of [campus, daily, culture]) {
  fs.writeFileSync(path.join(OUT, `${pack.id}.json`), JSON.stringify(pack, null, 2) + '\n', 'utf8')
  console.log(`写入 ${pack.id}.json：${pack.passages.length} 段对话，${pack.questions.length} 道题`)
}
