/** Made-up shops: the board over the arcade, the short text on the sign that sticks out, and the colors of both */
export interface ShopSign {
	name: string;
	short: string;
	background: number;
	text: number;
}

const Red = 0xC02A22, Yellow = 0xF2C230, White = 0xF1EFE8, Blue = 0x1F5AA0, Green = 0x1E7A4C, Ink = 0x23262B, Orange = 0xDD6B1F;

// The look is a file of the library with the same number (shopSign01 is the first). After a change here run tools/sign_glyphs.py and tools/export_models.mjs, and put the files in the library
export const ShopSigns: ShopSign[] = [
	{name: '阿福麵店', short: '麵', background: Red, text: White},
	{name: '順安藥局', short: '藥局', background: White, text: Green},
	{name: '大發五金', short: '五金', background: Yellow, text: Red},
	{name: '巧手髮廊', short: '髮廊', background: 0xB8447A, text: White},
	{name: '好味自助餐', short: '自助餐', background: Yellow, text: Ink},
	{name: '永興機車行', short: '機車', background: Blue, text: White},
	{name: '金寶銀樓', short: '銀樓', background: Red, text: Yellow},
	{name: '明亮眼鏡', short: '眼鏡', background: White, text: Blue},
	{name: '福記早餐', short: '早餐', background: Orange, text: White},
	{name: '平價水果', short: '水果', background: Green, text: Yellow},
	{name: '快樂文具', short: '文具', background: Blue, text: Yellow},
	{name: '老張牛肉麵', short: '牛肉麵', background: Ink, text: Yellow},
	{name: '家家洗衣', short: '洗衣', background: 0x3E9CC4, text: White},
	{name: '旺來彩券', short: '彩券', background: Yellow, text: Red},
	{name: '清涼飲料', short: '飲料', background: Green, text: White},
	{name: '安心牙醫', short: '牙醫', background: White, text: Red}
];

export const ShopSignCount = ShopSigns.length;

/** The sign that sticks out beside the board: its lower end, the height of a letter and what is left around them, meters above the foot of the model */
export const BladeSign = {bottom: 4, char: 0.78, margin: 0.2};
/** The highest point of each model: more letters, a longer blade. The map code keeps it under the top of the wall (mapmoor#143) */
export const ShopSignTops = ShopSigns.map(({short}) => BladeSign.bottom + short.length * BladeSign.char + BladeSign.margin);
