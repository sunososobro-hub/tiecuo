/** One song of the car radio (#565) */
export interface Song {
	/** Its file in the `radio/` folder of the R2 bucket `tiecuo-art` */
	file: string;
	/** What the screen shows, word for word as the owner wrote it */
	title: string;
	/** Its length, worked out from the size of the file on R2 (160 kbps all through) */
	seconds: number;
}

// The owner's own songs, all rights reserved (src/resources/reserved/README.md). The files are on R2 only.
// The titles are the table in `assets/music/README.md` of the repo cloudball: never made up here
export const RadioSongs: Song[] = [
	{file: 'pregame.mp3', title: '成為妳的月', seconds: 186.10},
	{file: 'track-01.mp3', title: '比鬼還可怕的人心', seconds: 193.15},
	{file: 'track-02.mp3', title: '逃避型人格', seconds: 259.37},
	{file: 'track-04a.mp3', title: '下輩子當雪', seconds: 183.02},
	{file: 'track-04b.mp3', title: '那時你把傷口都寫了一個名字', seconds: 240.05},
	{file: 'track-05.mp3', title: '瓶中信', seconds: 244.01},
	{file: 'track-06.mp3', title: '接住我', seconds: 217.90},
	{file: 'track-07.mp3', title: '讓我再想妳一遍在忘掉妳之前', seconds: 280.10},
	{file: 'track-08.mp3', title: '她只是被傷透了心', seconds: 182.09},
	{file: 'track-10.mp3', title: '花瓣餘生 (Emo)', seconds: 238.01},
	{file: 'track-11.mp3', title: '胡謅', seconds: 205.20},
	{file: 'track-12.mp3', title: '愛於虛實之間', seconds: 215.74},
	{file: 'track-13.mp3', title: '精神病患', seconds: 184.01},
	{file: 'track-14.mp3', title: '還在那頁', seconds: 222.50},
	{file: 'track-15.mp3', title: '一個人的房間', seconds: 140.62},
	{file: 'track-17.mp3', title: '溫柔樹洞', seconds: 199.22},
	{file: 'track-18.mp3', title: '神的一滴淚', seconds: 180.89},
	{file: 'track-19.mp3', title: '原來這就叫愛啊', seconds: 201.67},
	{file: 'track-20.mp3', title: '花瓣餘生', seconds: 216.05},
	{file: 'track-21.mp3', title: '我在光裡等你', seconds: 226.94},
	{file: 'track-23.mp3', title: '你說最陌生的相見', seconds: 250.01},
	{file: 'track-24.mp3', title: '交友軟體自介', seconds: 204.96},
	{file: 'track-25.mp3', title: 'NYX 曹植', seconds: 161.26}
];
