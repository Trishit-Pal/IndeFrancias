import * as m from '$lib/paraglide/messages';

const TIP_GETTERS = [
	m.french_tip_1,
	m.french_tip_2,
	m.french_tip_3,
	m.french_tip_4,
	m.french_tip_5
] as const;

export function tipForUnit(unitOrder: number): string {
	const getter = TIP_GETTERS[Math.abs(unitOrder) % TIP_GETTERS.length]!;
	return getter();
}
