// Mock DELF A2 exam: four skills, each scored out of 25. Listening & reading
// are auto-graded; writing & speaking are self-assessed against a rubric.
import type { MockExam } from '$lib/exam/types';

export const DELF_A2: MockExam = {
	id: 'delf-a2',
	title: 'Mock DELF A2',
	level: 'A2',
	sections: [
		{
			skill: 'listening',
			title: 'Compréhension de l’oral',
			instructions: 'Listen to each sentence and type exactly what you hear.',
			items: [
				{
					type: 'dictation',
					id: 'delf-a2-l1',
					audioText: 'Hier, Priya a visité un temple à Jaipur.',
					answer: 'Hier, Priya a visité un temple à Jaipur.',
					accept: [
						'Hier, Priya a visité un temple à Jaipur',
						'hier priya a visite un temple a jaipur'
					],
					hint: 'A past-tense sentence with a city name.'
				},
				{
					type: 'dictation',
					id: 'delf-a2-l2',
					audioText: 'Nous allons au marché à dix heures.',
					answer: 'Nous allons au marché à dix heures.',
					accept: [
						'Nous allons au marché à dix heures',
						'nous allons au marche a dix heures',
						'nous allons au marche a 10 heures',
						'nous allons au marche a 10h'
					],
					hint: 'A plan with a time.'
				},
				{
					type: 'dictation',
					id: 'delf-a2-l3',
					audioText: 'Le train pour Lyon part à quinze heures vingt.',
					answer: 'Le train pour Lyon part à quinze heures vingt.',
					accept: [
						'le train pour lyon part a quinze heures vingt',
						'le train pour lyon part a 15 heures 20',
						'le train pour lyon part a 15h20',
						'le train pour lyon part a 15 h 20'
					],
					hint: 'Listen carefully to the departure time on the 24-hour clock.'
				},
				{
					type: 'dictation',
					id: 'delf-a2-l4',
					audioText: 'Rohan a acheté deux kilos de mangues pour le dîner.',
					answer: 'Rohan a acheté deux kilos de mangues pour le dîner.',
					accept: [
						'rohan a achete deux kilos de mangues pour le diner',
						'rohan a achete 2 kilos de mangues pour le diner'
					],
					hint: 'Past tense with a quantity of fruit.'
				},
				{
					type: 'dictation',
					id: 'delf-a2-l5',
					audioText: 'Dimanche prochain, nous dînerons chez ma grand-mère.',
					answer: 'Dimanche prochain, nous dînerons chez ma grand-mère.',
					accept: [
						'dimanche prochain nous dinerons chez ma grand-mere',
						'dimanche prochain nous dinerons chez ma grand mere'
					],
					hint: 'Future tense describing a family visit.'
				}
			]
		},
		{
			skill: 'reading',
			title: 'Compréhension des écrits',
			instructions: 'Read each short text carefully and answer the questions.',
			items: [
				{
					type: 'mcq',
					id: 'delf-a2-r1',
					prompt:
						'« La semaine dernière, Dev a acheté un cadeau pour sa sœur. » When did Dev buy the gift?',
					options: ['Last week', 'Next week', 'Two weeks ago', 'Yesterday evening'],
					answerIndex: 0,
					explanation: '« La semaine dernière » means last week.'
				},
				{
					type: 'cloze',
					id: 'delf-a2-r2',
					text: 'Complete the past tense: « Nous avons {{}} le Taj Mahal. » (visiter)',
					answer: 'visité',
					accept: ['visité', 'visite'],
					hint: 'Past participle of visiter with avoir.'
				},
				{
					type: 'reading',
					id: 'delf-a2-r3',
					passage:
						"Salut Ananya, notre atelier de cuisine indienne commence samedi à 16 h à la maison de quartier de Toulouse. Peux-tu apporter du riz basmati ? Si tu prends le bus, descends à l'arrêt Jean-Jaurès. Merci et à samedi ! — Meera",
					questions: [
						{
							prompt: 'When and where does the cooking workshop start?',
							options: [
								'Sunday at 4 p.m. at Ananya’s apartment',
								'Saturday at 6 p.m. at the Jean-Jaurès station',
								'Friday at 4 p.m. at a restaurant in Toulouse',
								'Saturday at 4 p.m. at the Toulouse community center'
							],
							answerIndex: 3
						},
						{
							prompt: 'What does Meera ask Ananya to bring?',
							options: ['A bus ticket', 'Basmati rice', 'Indian spices', 'A recipe book'],
							answerIndex: 1
						}
					],
					hint: 'Check the day, hour, and the question starting with « Peux-tu ».'
				},
				{
					type: 'mcq',
					id: 'delf-a2-r4',
					prompt:
						'« La bibliothèque municipale est fermée le lundi matin. Elle ouvre du mardi au samedi, de 9 h à 18 h. » When can you visit the library?',
					options: [
						'Monday at 10 a.m.',
						'Tuesday at 7 p.m.',
						'Thursday at 3 p.m.',
						'Sunday at 11 a.m.'
					],
					answerIndex: 2,
					explanation: 'The library is open Tuesday through Saturday from 9 a.m. to 6 p.m. (18 h).'
				}
			]
		},
		{
			skill: 'writing',
			title: 'Production écrite',
			instructions: 'Write ~40 to 60 words, then self-assess honestly against the checklist.',
			prompt:
				'Écrivez un court message à un ami : qu’avez-vous fait le week-end dernier ? (Use the passé composé and an Indian context.)',
			modelAnswer:
				'Salut ! Le week-end dernier, je suis allé à Goa avec ma famille. Il faisait très beau samedi matin. Nous avons visité un vieux marché, nous avons nagé à la plage et j’ai mangé du poisson grillé. C’était un moment super ! Et toi, qu’est-ce que tu as fait ? À bientôt, Kabir.',
			rubric: [
				'I wrote at least 40 words',
				'I used the passé composé correctly (avoir/être + past participle)',
				'I described concrete past activities in sequence',
				'My spelling and accents are mostly correct',
				'The message reads naturally to a friend'
			]
		},
		{
			skill: 'speaking',
			title: 'Production orale',
			instructions: 'Record yourself (or speak aloud) for ~1 minute, then self-assess.',
			prompt:
				'Présentez votre famille : qui sont-ils, où habitent-ils, que font-ils ? (Parlez pendant une minute.)',
			modelAnswer:
				'Je m’appelle Meera et j’ai vingt-quatre ans. Dans ma famille, il y a quatre personnes : mon père, ma mère, mon frère et moi. Mes parents habitent à Chennai. Mon père travaille dans une banque et ma mère est professeure de mathématiques. Mon frère étudie à Pune, mais il rentre souvent le week-end. Nous aimons cuisiner ensemble le dimanche.',
			rubric: [
				'I spoke for about one minute without long pauses',
				'I introduced each family member clearly',
				'I used possessive adjectives (mon/ma/mes) accurately',
				'I used present-tense verbs correctly',
				'My pronunciation was clear and understandable'
			]
		}
	]
};
