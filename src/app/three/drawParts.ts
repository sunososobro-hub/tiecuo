/** Two draws with fewer vertices than this between them are one: the graphics card gets through these faster than through another draw */
const SmallGap = 3000;

/**
 * What of a mesh is drawn, for who looks at it. `ranges`: first vertex (or first of the index, where there is one) and how many, again and again.
 * `firstInstance`: the instances for this view start there in the buffer. three.js can neither draw several pieces of a mesh nor start in the middle
 */
export interface DrawParts {
	ranges?: number[];
	firstInstance?: number;
}

/** Stands between three.js and the pass while such a mesh is drawn: everything goes through, but for the draw itself */
class PartsPass {
	public pass: any = null;
	public parts: DrawParts = null;

	public setPipeline(pipeline: any): void {
		this.pass.setPipeline(pipeline);
	}

	public setBindGroup(index: number, group: any): void {
		this.pass.setBindGroup(index, group);
	}

	public setIndexBuffer(buffer: any, format: string): void {
		this.pass.setIndexBuffer(buffer, format);
	}

	public setVertexBuffer(slot: number, buffer: any): void {
		this.pass.setVertexBuffer(slot, buffer);
	}

	public setStencilReference(value: number): void {
		this.pass.setStencilReference(value);
	}

	public setBlendConstant(color: any): void {
		this.pass.setBlendConstant(color);
	}

	public draw(count: number, instances: number, first: number): void {
		const {ranges, firstInstance = 0} = this.parts;

		if (!ranges) {
			this.pass.draw(count, instances, first, firstInstance);

			return;
		}

		for (let i = 0; i < ranges.length; i += 2) {
			this.pass.draw(ranges[i + 1], instances, ranges[i], firstInstance);
		}
	}

	public drawIndexed(count: number, instances: number, first: number): void {
		const {ranges, firstInstance = 0} = this.parts;

		if (!ranges) {
			this.pass.drawIndexed(count, instances, first, 0, firstInstance);

			return;
		}

		for (let i = 0; i < ranges.length; i += 2) {
			this.pass.drawIndexed(ranges[i + 1], instances, ranges[i], 0, firstInstance);
		}
	}
}

/**
 * Lets `geometry.userData.parts` say what is drawn. Set it in `onBeforeRender`, which tells the camera.
 * @returns false on WebGL2, or if three.js has changed inside: then whole meshes have to be drawn, from their start
 */
export function installDrawParts(renderer: any): boolean {
	const {backend} = renderer;

	if (!backend.isWebGPUBackend || typeof backend._draw !== 'function') {
		return false;
	}

	const draw = backend._draw;
	const partsPass = new PartsPass();

	backend._draw = function (
		renderObject: any, info: any, data: any, pipeline: any, bindings: any, buffers: any, params: any, pass: any, sets: any, slot?: number
	): void {
		const parts: DrawParts = renderObject.geometry.userData.parts;

		if (!parts) {
			draw.call(this, renderObject, info, data, pipeline, bindings, buffers, params, pass, sets, slot);

			return;
		}

		partsPass.pass = pass;
		partsPass.parts = parts;
		draw.call(this, renderObject, info, data, pipeline, bindings, buffers, params, partsPass, sets, slot);

		if (parts.ranges) {
			// three.js has counted one, with everything between the first and the last
			let vertices = 0;

			for (let i = 1; i < parts.ranges.length; i += 2) {
				vertices += parts.ranges[i];
			}

			info.render.drawCalls += parts.ranges.length / 2 - 1;
			info.render.triangles += (vertices - params.vertexCount) / 3;
		}
	};

	return true;
}

/** @param pieces in the order of their start @param gap up to so many vertices between two are drawn with them @returns first and count, again and again */
export function joinRanges(pieces: {start: number; count: number}[], gap: number = SmallGap): number[] {
	const ranges: number[] = [];

	for (const piece of pieces) {
		const last = ranges.length - 2;

		if (last >= 0 && piece.start - (ranges[last] + ranges[last + 1]) < gap) {
			ranges[last + 1] = piece.start + piece.count - ranges[last];
		} else {
			ranges.push(piece.start, piece.count);
		}
	}

	return ranges;
}
