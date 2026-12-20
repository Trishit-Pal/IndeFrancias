// Mock DELF B1 exam: four skills, each scored out of 25. Listening & reading
// are auto-graded; writing & speaking are self-assessed against a rubric.
import type { MockExam } from '$lib/exam/types';

export const DELF_B1: MockExam = {
	id: 'delf-b1',
	title: 'Mock DELF B1',
	level: 'B1',
	sections: [
		{
			skill: 'listening',
			title: 'Compréhension de l’oral',
			instructions: 'Listen carefully to each sentence and transcribe what you hear.',
			items: [
				{
					type: 'listening',
					id: 'delf-b1-l1',
					audioText:
						"Bien que Priya soit fatiguée, elle continue à préparer l'examen DELF à Mumbai.",
					answer: "Bien que Priya soit fatiguée, elle continue à préparer l'examen DELF à Mumbai.",
					accept: [
						"bien que priya soit fatiguee elle continue a preparer l'examen delf a mumbai",
						'bien que priya soit fatiguee elle continue a preparer l examen delf a mumbai',
						"elle continue a preparer l'examen delf a mumbai"
					],
					hint: 'Subjunctive verb after bien que.'
				},
				{
					type: 'listening',
					id: 'delf-b1-l2',
					audioText:
						'En raison des fortes pluies, le festival franco-indien aura lieu dans la salle polyvalente.',
					answer:
						'En raison des fortes pluies, le festival franco-indien aura lieu dans la salle polyvalente.',
					accept: [
						'en raison des fortes pluies le festival franco-indien aura lieu dans la salle polyvalente',
						'en raison des fortes pluies le festival franco indien aura lieu dans la salle polyvalente',
						'le festival franco-indien aura lieu dans la salle polyvalente',
						'le festival franco indien aura lieu dans la salle polyvalente'
					],
					hint: 'Cause phrase with en raison de followed by simple future.'
				},
				{
					type: 'listening',
					id: 'delf-b1-l3',
					audioText:
						"Si j'avais su que les billets augmentaient, je les aurais réservés dès lundi.",
					answer: "Si j'avais su que les billets augmentaient, je les aurais réservés dès lundi.",
					accept: [
						"si j'avais su que les billets augmentaient je les aurais reserves des lundi",
						'si j avais su que les billets augmentaient je les aurais reserves des lundi',
						'je les aurais reserves des lundi'
					],
					hint: 'Past regret using si + plus-que-parfait and conditionnel passé.'
				},
				{
					type: 'listening',
					id: 'delf-b1-l4',
					audioText:
						'Avant de déménager à Bordeaux, Farhan a suivi une formation de trois mois en informatique.',
					answer:
						'Avant de déménager à Bordeaux, Farhan a suivi une formation de trois mois en informatique.',
					accept: [
						'avant de demenager a bordeaux farhan a suivi une formation de trois mois en informatique',
						'avant de demenager a bordeaux farhan a suivi une formation de 3 mois en informatique',
						'farhan a suivi une formation de trois mois en informatique'
					],
					hint: 'Watch the infinitive after avant de.'
				},
				{
					type: 'listening',
					id: 'delf-b1-l5',
					audioText:
						"Notre association propose des ateliers gratuits afin d'aider les nouveaux arrivants à s'intégrer.",
					answer:
						"Notre association propose des ateliers gratuits afin d'aider les nouveaux arrivants à s'intégrer.",
					accept: [
						"notre association propose des ateliers gratuits afin d'aider les nouveaux arrivants a s'integrer",
						'notre association propose des ateliers gratuits afin d aider les nouveaux arrivants a s integrer',
						'notre association propose des ateliers gratuits'
					],
					hint: 'Purpose clause introduced by afin de.'
				}
			]
		},
		{
			skill: 'reading',
			title: 'Compréhension des écrits',
			instructions: 'Read each text and answer the comprehension questions.',
			items: [
				{
					type: 'reading',
					id: 'delf-b1-r1',
					passage:
						"De plus en plus d'étudiants indiens choisissent la France pour poursuivre leurs études en ingénierie, en gestion ou en design. Si de nombreux programmes sont proposés en anglais, les responsables pédagogiques rappellent cependant qu'il faut maîtriser le français intermédiaire pour réussir au quotidien : chercher un logement, comprendre les démarches administratives et échanger naturellement avec ses collègues de promotion.",
					questions: [
						{
							prompt: 'Why is intermediate French still important according to the text?',
							options: [
								'To manage everyday life, housing, and administrative tasks in France',
								'Because English-taught programs are no longer offered in France',
								'Because universities demand C2 fluency before arrival',
								'Only to pass a final oral exam at the end of the master’s degree'
							],
							answerIndex: 0
						},
						{
							prompt: 'What contrast does the author highlight with « cependant »?',
							options: [
								'Studying engineering is easier than studying management',
								'Most Indian students return home after one semester',
								'Even when courses are in English, daily integration still requires French',
								'Administrative procedures in France are handled only in English'
							],
							answerIndex: 2
						}
					],
					hint: 'Look at what follows « cependant » and the colon.'
				},
				{
					type: 'reading',
					id: 'delf-b1-r2',
					passage:
						"Bonjour à tous, la collecte de vélos d'occasion organisée par le campus de Nantes est avancée à jeudi prochain en raison de la journée sans voiture. Les bénévoles qui souhaitent prêter main-forte peuvent s'inscrire avant mardi midi auprès de Sophie. N'hésitez pas à apporter vos anciens casques en bon état.",
					questions: [
						{
							prompt: 'What must volunteers do if they want to help?',
							options: [
								'Buy a new helmet before Thursday morning',
								'Sign up with Sophie before Tuesday noon',
								'Drop off bicycles on Friday evening',
								'Organize a separate car-free meeting on campus'
							],
							answerIndex: 1
						}
					],
					hint: 'Focus on the sentence mentioning « Les bénévoles ».'
				},
				{
					type: 'cloze',
					id: 'delf-b1-r3',
					text: 'Complétez au subjonctif : « Bien que Rohan {{}} beaucoup de réunions, il prend toujours le temps de relire le dossier. » (avoir)',
					answer: 'ait',
					accept: ['ait'],
					hint: 'Third-person singular present subjunctive of avoir.'
				},
				{
					type: 'mcq',
					id: 'delf-b1-r4',
					prompt:
						'« Je comprends votre urgence, mais notre équipe ne pourra malheureusement pas livrer le prototype avant la fin de la semaine prochaine. » What is the speaker doing?',
					options: [
						'Confirming that the prototype is already finished',
						'Asking the client to cancel the project immediately',
						'Blaming the client for a delayed payment',
						'Declining the urgent deadline politely and setting a later timeline'
					],
					answerIndex: 3,
					explanation:
						'« Je comprends…, mais… ne pourra malheureusement pas… avant la fin de la semaine prochaine » politely turns down the earlier deadline while giving a new timeframe.'
				}
			]
		},
		{
			skill: 'writing',
			title: 'Production écrite',
			instructions: 'Write ~120 words, then self-assess against the checklist.',
			prompt:
				'Écrivez une lettre formelle pour demander des informations sur un cours de français à Lyon (niveaux, horaires, tarifs et logement).',
			modelAnswer:
				"Madame, Monsieur, Je me permets de vous écrire afin d'obtenir des renseignements sur vos cours intensifs de français à Lyon. Actuellement ingénieure logicielle à Bengaluru, je prévois de m'installer en France en septembre prochain et je souhaite consolider mon niveau B1 avant le début de l'année universitaire. Pourriez-vous m'indiquer les dates précises des prochaines sessions, le nombre d'heures de cours hebdomadaires, le nombre moyen d'étudiants par groupe ainsi que les tarifs d'inscription ? Par ailleurs, j'aimerais savoir si votre établissement propose un test de niveau à l'arrivée et un accompagnement pour trouver une résidence étudiante ou une famille d'accueil dans le centre-ville. Je vous remercie par avance pour votre réponse et pour l'envoi de votre brochure détaillée. Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées. Kavya Nair",
			rubric: [
				'I used formal register (Madame, Monsieur, polite closing formula)',
				'I stated my background and purpose clearly',
				'I wrote at least 120 words',
				'Connectors link my ideas smoothly (par ailleurs, ainsi que, afin de)',
				'Spelling, verb tenses, and grammar are mostly correct'
			]
		},
		{
			skill: 'speaking',
			title: 'Production orale',
			instructions: 'Prepare a 3-minute monologue, then self-assess.',
			prompt: "Décrivez un voyage mémorable en utilisant le passé composé et l'imparfait.",
			modelAnswer:
				"Quand j'avais dix-neuf ans, mes amis et moi avons organisé un voyage d'une semaine au Rajasthan. C'était au mois de novembre : le ciel était dégagé et les soirées étaient beaucoup plus fraîches que prévu. Nous sommes d'abord arrivés à Udaipur, où nous avons visité le palais au bord du lac. Un après-midi, alors que nous nous promenions dans la vieille ville, un artisan nous a invités à découvrir son atelier de peinture miniature. Cette rencontre m'a profondément marqué parce que je ne connaissais pas du tout ce métier. À la fin du séjour, nous sommes rentrés fatigués mais heureux, avec l'envie de repartir très vite.",
			rubric: [
				'I spoke for about 3 minutes with steady pacing',
				'I alternated accurately between passé composé and imparfait',
				'I included concrete sensory and situational details',
				'Pronunciation and intonation were clear',
				'I concluded with a personal reflection or takeaway'
			]
		}
	]
};
