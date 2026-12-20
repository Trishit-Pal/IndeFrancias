// Mock DELF B2 exam: four skills, each scored out of 25. Listening & reading
// are auto-graded; writing & speaking are self-assessed against a rubric.
import type { MockExam } from '$lib/exam/types';

export const DELF_B2: MockExam = {
	id: 'delf-b2',
	title: 'Mock DELF B2',
	level: 'B2',
	sections: [
		{
			skill: 'listening',
			title: 'Compréhension de l’oral',
			instructions: 'Listen to each statement and type the sentence or its core clause.',
			items: [
				{
					type: 'listening',
					id: 'delf-b2-l1',
					audioText:
						'Malgré les défis logistiques, Arjun a réussi à obtenir son visa étudiant avant la rentrée.',
					answer:
						'Malgré les défis logistiques, Arjun a réussi à obtenir son visa étudiant avant la rentrée.',
					accept: [
						'malgre les defis logistiques arjun a reussi a obtenir son visa etudiant avant la rentree',
						'arjun a reussi a obtenir son visa etudiant avant la rentree',
						'malgre les defis logistiques arjun a obtenu son visa etudiant avant la rentree'
					],
					hint: 'Note malgré followed by passé composé.'
				},
				{
					type: 'listening',
					id: 'delf-b2-l2',
					audioText:
						'Bien que la transition énergétique coûte cher à court terme, elle réduira durablement la dépendance aux importations.',
					answer:
						'Bien que la transition énergétique coûte cher à court terme, elle réduira durablement la dépendance aux importations.',
					accept: [
						'bien que la transition energetique coute cher a court terme elle reduira durablement la dependance aux importations',
						'elle reduira durablement la dependance aux importations',
						'la transition energetique reduira durablement la dependance aux importations'
					],
					hint: 'Concessive clause paired with the simple future.'
				},
				{
					type: 'listening',
					id: 'delf-b2-l3',
					audioText:
						"À en croire la directrice, les nouveaux laboratoires conjoints entre Pune et Grenoble ouvriront dès l'automne.",
					answer:
						"À en croire la directrice, les nouveaux laboratoires conjoints entre Pune et Grenoble ouvriront dès l'automne.",
					accept: [
						"a en croire la directrice les nouveaux laboratoires conjoints entre pune et grenoble ouvriront des l'automne",
						'a en croire la directrice les nouveaux laboratoires conjoints entre pune et grenoble ouvriront des l automne',
						"les nouveaux laboratoires conjoints entre pune et grenoble ouvriront des l'automne",
						"les nouveaux laboratoires entre pune et grenoble ouvriront des l'automne"
					],
					hint: 'Reported claim using « à en croire ».'
				},
				{
					type: 'listening',
					id: 'delf-b2-l4',
					audioText:
						'Loin de décourager les candidates, la complexité du concours semble au contraire renforcer leur détermination.',
					answer:
						'Loin de décourager les candidates, la complexité du concours semble au contraire renforcer leur détermination.',
					accept: [
						'loin de decourager les candidates la complexite du concours semble au contraire renforcer leur determination',
						'la complexite du concours semble au contraire renforcer leur determination',
						'la complexite du concours renforce leur determination'
					],
					hint: 'Note the feminine plural agreement in « les candidates ».'
				},
				{
					type: 'listening',
					id: 'delf-b2-l5',
					audioText:
						"Faute de consensus municipal, le débat sur la piétonnisation du centre-ville a été reporté à l'année prochaine.",
					answer:
						"Faute de consensus municipal, le débat sur la piétonnisation du centre-ville a été reporté à l'année prochaine.",
					accept: [
						"faute de consensus municipal le debat sur la pietonnisation du centre-ville a ete reporte a l'annee prochaine",
						'faute de consensus municipal le debat sur la pietonnisation du centre ville a ete reporte a l annee prochaine',
						"le debat sur la pietonnisation du centre-ville a ete reporte a l'annee prochaine",
						'le debat sur la pietonnisation du centre ville a ete reporte'
					],
					hint: 'Cause phrase using « faute de » with passive past tense.'
				}
			]
		},
		{
			skill: 'reading',
			title: 'Compréhension des écrits',
			instructions: 'Analyse each argumentative excerpt and answer the questions.',
			items: [
				{
					type: 'reading',
					id: 'delf-b2-r1',
					passage:
						"Si l'on veut réduire les inégalités d'accès à l'éducation, il faudrait investir davantage dans le numérique rural et la fiabilité du réseau. En revanche, la technologie seule ne suffit pas sans une formation continue des enseignants ni sans contenus adaptés aux langues locales. Dans plusieurs districts, les tablettes distribuées sans accompagnement pédagogique restent inutilisées au bout de quelques mois.",
					questions: [
						{
							prompt: 'What limitation does the author emphasize?',
							options: [
								'Technology alone is insufficient without teacher training and adapted content',
								'Rural schools already possess too many digital devices',
								'Local languages prevent students from benefiting from tablets',
								'Network reliability matters far less than device brands'
							],
							answerIndex: 0
						},
						{
							prompt: 'Why does the author mention unused tablets?',
							options: [
								'To argue against all public funding for rural education',
								'To prove that learners universally prefer printed textbooks',
								'To illustrate that hardware fails without pedagogical guidance',
								'To suggest that tablets break quickly in humid climates'
							],
							answerIndex: 2
						}
					]
				},
				{
					type: 'reading',
					id: 'delf-b2-r2',
					passage:
						"Longtemps perçu comme un luxe réservé aux cadres, le télétravail s'est banalisé depuis cinq ans. Pourtant, une enquête menée auprès de salariés à Bengaluru et à Lyon révèle un paradoxe : s'il réduit le temps de transport et favorise l'autonomie, il brouille aussi la frontière entre vie professionnelle et vie privée, surtout chez les jeunes diplômés.",
					questions: [
						{
							prompt: 'What paradox does the survey identify?',
							options: [
								'Remote work raises salaries while reducing job security',
								'Remote work saves commuting time yet blurs work-life boundaries',
								'Commuters in Lyon work longer hours than those in Bengaluru',
								'Senior managers reject remote work more frequently than graduates'
							],
							answerIndex: 1
						}
					]
				},
				{
					type: 'cloze',
					id: 'delf-b2-r3',
					text: 'Complétez au subjonctif : « La fondation finance ces bourses pour que les jeunes chercheuses {{}} collaborer librement entre Mumbai et Strasbourg. » (pouvoir)',
					answer: 'puissent',
					accept: ['puissent']
				},
				{
					type: 'mcq',
					id: 'delf-b2-r4',
					prompt:
						'« Le rapport souligne la hausse du tourisme durable ; en revanche, la capacité d’accueil des petites villes demeure insuffisante. » What logical relation does « en revanche » express?',
					options: [
						'Cause and effect',
						'Chronological sequence',
						'Illustrative example',
						'Contrast or counterbalance'
					],
					answerIndex: 3,
					explanation:
						'« En revanche » introduces a contrasting counterbalance ("on the other hand / by contrast").'
				}
			]
		},
		{
			skill: 'writing',
			title: 'Production écrite',
			instructions: 'Write ~250 words defending a nuanced viewpoint, then self-assess.',
			prompt:
				'Rédigez un essai : faut-il imposer le français dans certaines institutions en Inde ?',
			modelAnswer:
				"La mondialisation des échanges universitaires et économiques relance régulièrement le débat sur la place des langues étrangères en Inde. Faut-il pour autant rendre le français obligatoire dans certaines institutions ? Si cette option présente des atouts indéniables, elle comporte également des risques qu'il convient de nuancer. D'une part, encourager l'apprentissage du français ouvre des perspectives concrètes pour les étudiants et les professionnels. En tant que langue de travail dans de nombreuses organisations internationales, mais aussi dans les secteurs de l'aéronautique, de l'hôtellerie et de la recherche scientifique, le français constitue un véritable levier de mobilité vers l'Europe, le Canada ou l'Afrique francophone. De plus, l'Inde entretient déjà des liens historiques et culturels féconds avec la francophonie, notamment à Pondichéry et dans le réseau des Alliances françaises. D'autre part, imposer une langue européenne supplémentaire risque d'accentuer les inégalités entre les établissements urbains bien dotés et les écoles rurales où la maîtrise des langues régionales et de l'anglais demeure prioritaire. Une obligation uniforme pourrait même être perçue comme une contrainte déconnectée des réalités locales, au détriment d'une adhésion sincère des élèves et des familles. En effet, on apprend rarement durablement une langue subie plutôt que choisie. En conclusion, plutôt que d'imposer le français de manière coercitive, les institutions gagneraient à adopter une politique volontariste : multiplier les options facultatives, financer la formation continue des enseignants et proposer des bourses de mobilité ciblées afin que ce choix reste réellement accessible à tous.",
			rubric: [
				'Clear introduction, thesis, and balanced counter-argument',
				'Appropriate B2 connectors (d’une part, d’autre part, de plus, plutôt que)',
				'Developed to roughly 250 words',
				'Consistent formal essay register without colloquialisms',
				'Few serious errors in syntax, mood, or agreement'
			]
		},
		{
			skill: 'speaking',
			title: 'Production orale',
			instructions: 'Defend an opinion for ~5 minutes, then self-assess.',
			prompt: 'Argumentez pour ou contre le télétravail permanent.',
			modelAnswer:
				"Je souhaite défendre une position nuancée face à la généralisation du télétravail permanent. Certes, cette organisation répond à des attentes légitimes : elle épargne aux salariés de longs trajets quotidiens dans des métropoles congestionnées, réduit l'empreinte carbone liée aux déplacements et offre une autonomie appréciable pour concilier vie familiale et responsabilités professionnelles. Pour les entreprises, elle élargit aussi le vivier de recrutement au-delà d'une seule ville. Néanmoins, rendre le télétravail totalement permanent comporte des limites majeures. Sur le plan humain, l'absence prolongée de contacts informels fragilise la cohésion des équipes et complique l'intégration des jeunes recrutés, qui apprennent beaucoup par observation. En outre, tout le monde ne dispose pas d'un logement calme ni d'une connexion fiable, ce qui creuse les inégalités sociales entre collègues. Par conséquent, plutôt que d'opposer strictement présentiel et distance, le modèle hybride me paraît préférable : deux jours de présence commune pour favoriser la créativité et le mentorat, associés à trois jours à distance pour les tâches exigeant de la concentration.",
			rubric: [
				'Structured argument supported by concrete examples',
				'Used varied B2 linking words (certes, néanmoins, en outre, par conséquent)',
				'Sustained delivery for about 5 minutes',
				'Anticipated and answered implicit counterpoints',
				'Clear, natural pronunciation and steady intonation'
			]
		}
	]
};
