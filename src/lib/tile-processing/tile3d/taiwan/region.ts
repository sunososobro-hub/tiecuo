interface Bounds {
	minLat: number;
	maxLat: number;
	minLon: number;
	maxLon: number;
}

// Rough boxes, kept clear of the Fujian coast
const TaiwanBounds: Bounds[] = [
	{minLat: 21.8, maxLat: 25.4, minLon: 119.95, maxLon: 122.1}, // Main island, Green Island, Orchid Island
	{minLat: 23.1, maxLat: 23.9, minLon: 119.3, maxLon: 119.8}, // Penghu
	{minLat: 24.38, maxLat: 24.54, minLon: 118.21, maxLon: 118.51}, // Kinmen
	{minLat: 25.93, maxLat: 26.4, minLon: 119.88, maxLon: 120.52} // Matsu
];

export default function isInTaiwan(lat: number, lon: number): boolean {
	return TaiwanBounds.some(b => lat >= b.minLat && lat <= b.maxLat && lon >= b.minLon && lon <= b.maxLon);
}
