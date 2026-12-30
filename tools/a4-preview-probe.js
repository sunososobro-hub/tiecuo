// Local Preview only. Record requests for actual GLBs and the actual renderer.
(() => {
	let seed = 412;
	Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const requests = {};
	const original = window.fetch;
	window.fetch = async function (...args) {
		const url = String(args[0]?.url ?? args[0]);
		const response = await original.apply(this, args);
		if (url.startsWith('https://models.jovenven.com/o/') && url.endsWith('.glb')) {
			requests[url.slice('https://models.jovenven.com/o/'.length)] = response.status;
		}
		return response;
	};
	window.a4Requests = requests;
	window.a4Adapter = null;
	if (window.GPUAdapter) {
		const request = GPUAdapter.prototype.requestDevice;
		GPUAdapter.prototype.requestDevice = function (...args) {
			window.a4Adapter = {vendor: this.info.vendor, architecture: this.info.architecture, fallback: this.info.isFallbackAdapter};
			return request.apply(this, args);
		};
	}
	window.a4WebGL = null;
	const method = WebGL2RenderingContext.prototype.drawElements;
	WebGL2RenderingContext.prototype.drawElements = function (...args) {
		if (!window.a4WebGL) {
			const ext = this.getExtension('WEBGL_debug_renderer_info');
			window.a4WebGL = ext ? this.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'WebGL2';
		}
		return method.apply(this, args);
	};
})();
