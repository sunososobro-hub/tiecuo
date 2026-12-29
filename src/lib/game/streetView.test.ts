import {describeViewpoint, hereHash, streetViewUrl, Viewpoint} from "./streetView";

const view: Viewpoint = {lat: 25.034, lon: 121.56325, heading: 44, pitch: 0, fov: 75};

describe('streetView', () => {
	it('says where and which way', () => {
		expect(describeViewpoint(view)).toBe('25.03400, 121.56325 臉朝東北');
		expect(describeViewpoint({...view, heading: 359})).toBe('25.03400, 121.56325 臉朝北');
		expect(describeViewpoint({...view, heading: 265})).toBe('25.03400, 121.56325 臉朝西');
	});

	it('opens street view at the same place and way', () => {
		expect(streetViewUrl(view)).toBe('https://www.google.com/maps/@?api=1&map_action=pano' +
			'&viewpoint=25.03400,121.56325&heading=44&pitch=0&fov=75');
	});

	it('keeps within what the address takes', () => {
		expect(streetViewUrl({...view, heading: -90, pitch: -120, fov: 140})).toContain('&heading=270&pitch=-90&fov=100');
	});

	it('writes a link back into the game', () => {
		expect(hereHash({...view, heading: -90})).toBe('#25.03400,121.56325,5.00,270.00,10.00');
	});
});
