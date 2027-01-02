() => {
    const seconds = 4;
    const speed = 1.05;

    function point(pose, strength, elapsed) {
        const [x,y,z] = pose.priorXYZ;
        const {yaw,pitch} = pose;
        const distance = speed * elapsed;
        return [
            x+Math.cos(yaw)*distance,
            y+0.02*Math.sin(2*Math.PI*1.8*elapsed),
            z+Math.sin(yaw)*distance,
            yaw,pitch+0.095*elapsed/seconds,...strength,
        ];
    }

    window.captureShutterStill = (pose, strength, elapsed) =>
        window.renderWalkFrame(point(pose,strength,elapsed)).toDataURL("image/png");

    window.recordShutterWalk = async (pose,strength) => {
        const canvas = window.renderWalkFrame(point(pose,strength,0));
        const stream = canvas.captureStream(0);
        const track = stream.getVideoTracks()[0];
        const mimeType = "video/webm;codecs=vp8";
        const recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond:8000000});
        const chunks = [];
        const timestamps = [];
        const stopped = new Promise((resolve,reject) => {
            recorder.ondataavailable = ({data}) => { if (data.size) chunks.push(data); };
            recorder.onstop = resolve;
            recorder.onerror = ({error}) => reject(error);
        });
        let start;
        try {
            await new Promise((resolve,reject) => {
                recorder.onstart = resolve;
                recorder.onerror = ({error}) => reject(error);
                recorder.start();
                window.renderWalkFrame(point(pose,strength,0));
                track.requestFrame();
            });
            recorder.onerror = ({error}) => { console.error(error); };
            await new Promise((resolve,reject) => {
                function tick(now) {
                    try {
                        if (document.visibilityState !== "visible") throw new Error("Keep the capture tab visible");
                        if (start === undefined) start = now;
                        const elapsed = (now-start)/1000;
                        window.renderWalkFrame(point(pose,strength,Math.min(elapsed,seconds)));
                        timestamps.push(elapsed);
                        track.requestFrame();
                        if (elapsed < seconds) window.captureRequestFrame(tick);
                        else window.captureRequestFrame(resolve);
                    } catch (error) {
                        reject(error);
                    }
                }
                window.captureRequestFrame(tick);
            });
        } finally {
            if (recorder.state !== "inactive") recorder.stop();
            track.stop();
        }
        await stopped;
        const clip = new Blob(chunks,{type:mimeType});
        if (!clip.size) throw new Error("The browser recorder produced an empty clip");
        const data = await new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(clip);
        });
        const gaps = timestamps.slice(1).map((time,i) => time-timestamps[i]);
        const sampledFps = (timestamps.length-1)/timestamps.at(-1);
        const slowFraction = gaps.filter(gap => gap > 0.05).length/Math.max(1,gaps.length);
        return {
            data,timestamps,sampledFps,slowFraction,
            normalCadence: sampledFps >= 27 && slowFraction <= 0.1 && timestamps.at(-1) >= 3.9,
        };
    };
}
