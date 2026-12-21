// Mock DALF C1 exam: four skills, each scored out of 25. Listening & reading
// are auto-graded; writing & speaking are self-assessed against a rubric.
import type { MockExam } from '$lib/exam/types';

export const DALF_C1: MockExam = {
	id: 'dalf-c1',
	title: 'Mock DALF C1',
	level: 'C1',
	sections: [
		{
			skill: 'listening',
			title: 'Compréhension de l’oral',
			instructions:
				'Listen to each exposé excerpt and transcribe the thesis sentence or its main clause.',
			items: [
				{
					type: 'listening',
					id: 'dalf-c1-l1',
					audioText:
						"La question n'est pas de savoir si la diaspora indienne influence la francophonie, mais comment cette influence reconfigure les normes linguistiques.",
					answer:
						"La question n'est pas de savoir si la diaspora indienne influence la francophonie, mais comment cette influence reconfigure les normes linguistiques.",
					accept: [
						"la question n'est pas de savoir si la diaspora indienne influence la francophonie mais comment cette influence reconfigure les normes linguistiques",
						'la question n est pas de savoir si la diaspora indienne influence la francophonie mais comment cette influence reconfigure les normes linguistiques',
						'comment cette influence reconfigure les normes linguistiques',
						'la diaspora indienne influence la francophonie et reconfigure les normes linguistiques'
					]
				},
				{
					type: 'listening',
					id: 'dalf-c1-l2',
					audioText:
						"Force est de constater que l'essor des plateformes numériques accélère tout à la fois la circulation des savoirs et la standardisation des discours.",
					answer:
						"Force est de constater que l'essor des plateformes numériques accélère tout à la fois la circulation des savoirs et la standardisation des discours.",
					accept: [
						"force est de constater que l'essor des plateformes numeriques accelere tout a la fois la circulation des savoirs et la standardisation des discours",
						'force est de constater que l essor des plateformes numeriques accelere tout a la fois la circulation des savoirs et la standardisation des discours',
						"l'essor des plateformes numeriques accelere la circulation des savoirs et la standardisation des discours",
						'l essor des plateformes numeriques accelere la circulation des savoirs et la standardisation des discours'
					]
				},
				{
					type: 'listening',
					id: 'dalf-c1-l3',
					audioText:
						'Quand bien même les modèles algorithmiques gagneraient en précision, ils ne sauraient se substituer au jugement éthique du chercheur.',
					answer:
						'Quand bien même les modèles algorithmiques gagneraient en précision, ils ne sauraient se substituer au jugement éthique du chercheur.',
					accept: [
						'quand bien meme les modeles algorithmiques gagneraient en precision ils ne sauraient se substituer au jugement ethique du chercheur',
						'ils ne sauraient se substituer au jugement ethique du chercheur',
						'les modeles algorithmiques ne sauraient se substituer au jugement ethique du chercheur'
					]
				},
				{
					type: 'listening',
					id: 'dalf-c1-l4',
					audioText:
						'Loin de clore le débat sur la sobriété urbaine, cette publication met en lumière les angles morts des politiques de rénovation.',
					answer:
						'Loin de clore le débat sur la sobriété urbaine, cette publication met en lumière les angles morts des politiques de rénovation.',
					accept: [
						'loin de clore le debat sur la sobriete urbaine cette publication met en lumiere les angles morts des politiques de renovation',
						'cette publication met en lumiere les angles morts des politiques de renovation',
						'loin de clore le debat cette publication met en lumiere les angles morts des politiques de renovation'
					]
				},
				{
					type: 'listening',
					id: 'dalf-c1-l5',
					audioText:
						"Il n'en demeure pas moins que l'accès aux archives coloniales suppose une coopération équilibrée entre institutions indiennes et européennes.",
					answer:
						"Il n'en demeure pas moins que l'accès aux archives coloniales suppose une coopération équilibrée entre institutions indiennes et européennes.",
					accept: [
						"il n'en demeure pas moins que l'acces aux archives coloniales suppose une cooperation equilibree entre institutions indiennes et europeennes",
						'il n en demeure pas moins que l acces aux archives coloniales suppose une cooperation equilibree entre institutions indiennes et europeennes',
						"l'acces aux archives coloniales suppose une cooperation equilibree entre institutions indiennes et europeennes",
						'l acces aux archives coloniales suppose une cooperation equilibree'
					]
				}
			]
		},
		{
			skill: 'reading',
			title: 'Compréhension des écrits',
			instructions: 'Synthèse et analyse : identify convergences, implicit stances, and nuance.',
			items: [
				{
					type: 'reading',
					id: 'dalf-c1-r1',
					passage:
						"Document A : Dans un contexte de concurrence scientifique accrue, la maîtrise du français ouvre aux chercheurs indiens des réseaux universitaires et des financements européens souvent sous-exploités. Toutefois, cet atout demeure inégalement réparti selon l'origine géographique et le milieu socio-économique. Document B : Promouvoir une langue étrangère sans articuler cet enseignement aux langues vernaculaires expose les sociétés multilingues à une hiérarchisation symbolique des savoirs. Seul un apprentissage critique et contextualisé permet d'éviter une simple imitation culturelle.",
					questions: [
						{
							prompt: 'What convergence links Document A and Document B?',
							options: [
								'Both warn that unexamined promotion of French carries risks of inequality or imbalance',
								'Both advocate replacing regional languages with French in higher education',
								'Both conclude that European funding should be declined by Indian universities',
								'Both assert that multilingualism slows scientific collaboration'
							],
							answerIndex: 0
						},
						{
							prompt: 'How does Document B complement Document A?',
							options: [
								'It contradicts Document A by denying any academic value in learning French',
								'It shifts the focus from geographic access to the risk of symbolic hierarchy among languages',
								'It narrows the discussion strictly to short-term engineering scholarships',
								'It claims that socio-economic background no longer shapes access to education'
							],
							answerIndex: 1
						}
					]
				},
				{
					type: 'reading',
					id: 'dalf-c1-r2',
					passage:
						"Traduire un roman de Kolkata vers le français ne consiste pas à transposer des équivalences neutres. Chaque terme résiduel — nom de rue, rythme d'interpellation, silence social — résiste à la domestication. Ce n'est pas un échec de la traduction, mais la preuve qu'une langue ne se laisse pas réduire à un simple code transparent.",
					questions: [
						{
							prompt: 'What does the author imply about untranslatable terms?',
							options: [
								'They should be omitted so French readers face no friction',
								'They prove the translator lacks sufficient command of French',
								'They reveal that language carries cultural density beyond neutral decoding',
								'They demonstrate that regional novels cannot circulate internationally'
							],
							answerIndex: 2
						}
					]
				},
				{
					type: 'mcq',
					id: 'dalf-c1-r3',
					prompt:
						"« Cette réforme est ambitieuse sur le papier ; de là à prétendre qu'elle résoudra la crise dès l'an prochain, loin s'en faut. » What does « loin s'en faut » convey?",
					options: [
						'A cautious agreement — to a fair extent',
						'A mark of indifference — it hardly matters',
						'A forecast of gradual delay — far later than planned',
						'A strong denial — far from it'
					],
					answerIndex: 3,
					explanation:
						'« Loin s’en faut » is a high-register idiom expressing firm negation ("far from it").'
				},
				{
					type: 'cloze',
					id: 'dalf-c1-r4',
					text: 'Complétez avec le mode approprié après « quand bien même » : « Quand bien même cette réforme {{}} ambitieuse, elle se heurterait à des pesanteurs institutionnelles. » (être)',
					answer: 'serait',
					accept: ['serait']
				}
			]
		},
		{
			skill: 'writing',
			title: 'Essai argumenté',
			instructions: 'Write a structured C1 essay (~350 to 400 words), then self-assess.',
			prompt:
				"Synthèse et essai : le français peut-il être un atout pour l'Inde sans devenir un instrument de domination culturelle ?",
			modelAnswer:
				"À l'heure où le multilinguisme est souvent célébré comme un facteur d'ouverture tout en demeurant traversé par des rapports de force historiques, la place du français en Inde soulève une interrogation féconde. Peut-il constituer un levier stratégique sans reconduire une asymétrie culturelle héritée du passé ? Force est de constater que la langue française ne saurait se réduire à un vestige colonial. Qu'il s'agisse des échanges scientifiques avec les pôles de recherche européens, des coopérations industrielles ou de la circulation de la pensée critique, sa maîtrise élargit l'horizon des étudiants et des chercheurs indiens. Par ailleurs, la présence ancienne de communautés francophones à Pondichéry ou à Chandernagor rappelle que le français a aussi été approprié localement, hors de tout monopole métropolitain. Il n'en demeure pas moins que toute politique linguistique comporte une part de hiérarchisation implicite. Valoriser une langue étrangère sans ancrer son enseignement dans le dialogue avec les langues vernaculaires expose le système éducatif à un double risque : la dévalorisation des savoirs locaux et l'accentuation d'une sélection sociale favorable aux élites urbaines déjà familiarisées avec l'anglais. Promouvoir le français comme unique horizon de prestige reviendrait alors, loin s'en faut, à favoriser une véritable émancipation intellectuelle. Dès lors, la condition d'un rayonnement réciproque réside moins dans le volume d'heures enseignées que dans la philosophie même de la transmission. Plutôt que de reproduire un modèle descendant, centré exclusivement sur la norme hexagonale, les établissements indiens et leurs partenaires francophones gagneraient à miser sur la traduction croisée, la co-construction de cursus bilingues et la reconnaissance pleine et entière des variétés francophones issues d'Afrique, des Caraïbes ou de l'océan Indien. Cette décentration permettrait d'inscrire le français dans un écosystème pluriel, attentif aux littératures tamoule, bengalie, marathie ou hindi. À ce prix seulement, l'apprentissage cesse d'être un signe de distinction socialement excluant pour devenir un espace partagé de création et d'analyse. En définitive, le français ne devient un atout émancipateur pour l'Inde qu'à partir du moment où il accepte de renoncer à toute centralité symbolique pour entrer en conversation égale avec les autres langues du sous-continent.",
			rubric: [
				'Synthèse integrating historical, academic, and socio-linguistic tensions',
				'Clear personal thesis defended with nuance',
				'C1 connectors and nominalisation (force est de constater, il n’en demeure pas moins, dès lors)',
				'Developed to roughly 350 to 400 words',
				'Consistent academic register and lexical precision'
			]
		},
		{
			skill: 'speaking',
			title: 'Exposé',
			instructions: 'Deliver a 10-minute exposé with an announced plan, then self-assess.',
			prompt:
				"Présentez un exposé sur l'impact de la francophonie sur la mobilité étudiante indienne.",
			modelAnswer:
				"Introduction : Face à la diversification croissante des destinations d'études, la francophonie attire un nombre croissant de diplômés indiens. Comment cette dynamique reconfigure-t-elle la mobilité étudiante tout en révélant des fractures persistantes ? Nous examinerons d'abord ses atouts académiques, avant d'en mesurer les limites structurelles, puis d'esquisser des pistes de coopération équilibrée. I. Atouts académiques et scientifiques : la France, le Québec et la Suisse offrent des formations spécialisées, des frais publics relativement accessibles et une passerelle vers des réseaux de recherche européens. L'apprentissage du français transforme une mobilité diplômante en véritable capital interculturel. II. Limites et inégalités d'accès : les démarches de visa, le coût de la vie urbaine et la concentration des alliances linguistiques dans les métropoles créent un filtre socio-économique. En outre, certains étudiants restent confinés dans des bulles anglophones, faute de préparation pragmatique suffisante. III. Vers une coopération réciproque : il conviendrait de renforcer l'orientation avant le départ, d'étendre les bourses en région et d'encourager davantage la mobilité inverse des étudiants francophones vers les universités indiennes. Conclusion : la francophonie ne portera pleinement ses fruits qu'en passant d'une logique d'attractivité unilatérale à une véritable circulation mutuelle des savoirs.",
			rubric: [
				'Clear introduction, problématique, and explicitly announced plan',
				'Sustained delivery for about 10 minutes',
				'Accurate command of abstract academic vocabulary',
				'Engages meaningfully with counter-arguments and structural limits',
				'Coherent transitions and composed oral delivery'
			]
		}
	]
};
