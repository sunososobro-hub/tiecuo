import config from "~/resources/config.json";

/**
 * Whether the red and yellow lines along the roads are those a city has mapped, where one has (mapmoor#175, `docs/kerb-paint.md` there), and
 * not guessed: `kerbPaint.mapped` of config.json, `?kerbpaint=0` in the address
 */
export default function hasKerbPaint(search: string): boolean {
	const asked = new URLSearchParams(search).get('kerbpaint');

	return asked === null ? config.kerbPaint.mapped : asked !== '0';
}
