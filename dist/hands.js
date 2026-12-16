(() => {
  'use strict';
  // Loading this file does not request a camera or load the recognition engine.
  const assets = new URL('vision/', document.currentScript?.src || document.baseURI).href;
  let active = null;
  const limit = n => Math.max(0, Math.min(1, n));
  const midpoint = (a, b) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2});

  // All distances use the image aspect ratio and a scale measured on the same hand.
  function classify(hands, aspect, last) {
    if (!hands.length) return {gesture:'none', x:last.x, y:last.y};
    const dist = (a,b) => Math.hypot((a.x-b.x)*aspect, a.y-b.y);
    const palm = h => Math.max(dist(h[0],h[9]), dist(h[5],h[17]), .01);
    const point = (gesture, p) => ({gesture, x:limit(1-p.x), y:limit(p.y)});
    let [h, other] = hands;
    if (other) {
      const size = (palm(h)+palm(other))*.5;
      const peak = midpoint(h[8],other[8]), base = midpoint(h[4],other[4]);
      const separation = last.gesture === 'heart' ? 1 : .76;
      if (dist(h[8],other[8]) < size*separation &&
          dist(h[4],other[4]) < size*separation &&
          dist(h[5],other[5]) > size*.88 &&
          base.y-peak.y > size*.26 &&
          Math.abs(base.x-peak.x)*aspect < size*.8) {
        return point('heart', midpoint(peak,base));
      }
      // Detection order can change between frames. Stay with the current hand.
      const previous = {x:1-last.x, y:last.y};
      if (last.gesture !== 'none' && dist(previous,other[8]) < dist(previous,h[8])) h = other;
    }
    const size = palm(h);
    const extended = [8,12,16,20].map(i =>
      dist(h[i],h[i-3]) > dist(h[i-2],h[i-3])*1.36 &&
      dist(h[i],h[0]) > dist(h[i-2],h[0])*1.12
    );
    const count = extended.filter(Boolean).length;
    const gap = dist(h[4],h[8])/size;
    const center = midpoint(h[0],h[9]);
    // A folded thumb can lie over the index finger in a fist.
    const pinch = gap < (last.gesture === 'pinch' ? .4 : .28) &&
      (count > 0 || dist(h[8],center) > .74*size);
    if (pinch) return point('pinch', h[8]);
    if (!count && [8,12,16,20].every(i => dist(h[i], h[0]) < size*1.28)) {
      return point('fist', center);
    }
    if (count >= 3 && extended[0] && gap > (count === 4 ? .35 : .45) && dist(h[8],h[20]) > size*.69) {
      return point('open', h[8]);
    }
    if (extended[0] && count === 1) return point('point', h[8]);
    return point('move', h[8]);
  }

  function tracker() {
    let last = {gesture:'none',x:.5,y:.5};
    let candidate = '', ticks = 0;
    return (hands, aspect) => {
      const raw = classify(hands,aspect,last);
      if (candidate !== raw.gesture) { candidate = raw.gesture; ticks = 0; }
      ticks++;
      const required = candidate==='heart' || candidate==='none' ? 3 : 2;
      const weight = last.gesture === 'none' ? 1 : .53;
      last = {
        gesture: ticks >= required ? candidate : last.gesture,
        x:last.x+(raw.x-last.x)*weight,
        y:last.y+(raw.y-last.y)*weight
      };
      return {...last};
    };
  }

  function stop() {
    const job = active;
    if (!job) return;
    active = null;
    job.cancel();
    cancelAnimationFrame(job.frame);
    clearTimeout(job.deadline);
    job.stream?.getTracks().forEach(t => t.stop());
    if (job.stream && job.video.srcObject === job.stream) {
      job.video.pause();
      job.video.srcObject = null;
    }
    job.detector?.close();
  }

  async function model(job) {
    const {FilesetResolver,HandLandmarker} = await import(assets+'vision_bundle.js');
    const files = await FilesetResolver.forVisionTasks(assets.slice(0,-1));
    if (active !== job) return;
    const detector = await HandLandmarker.createFromOptions(files, {
      baseOptions:{modelAssetPath:assets+'hand_landmarker.task',delegate:'CPU'},
      runningMode:'VIDEO',numHands:2,
      minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.48
    });
    if (active !== job) detector.close();
    else job.detector = detector;
  }

  function cameraMessage(e) {
    if (['NotAllowedError','SecurityError'].includes(e.name)) return '请在浏览器中允许使用摄像头，再试一次。';
    if (e.name === 'NotFoundError') return '没有找到摄像头，可以继续用触屏或鼠标。';
    if (e.name === 'NotReadableError') return '摄像头忙，请关闭其他使用它的应用后重试。';
    return '摄像头无法启动，请用系统浏览器打开网页后重试。';
  }
  async function start(video,onUpdate) {
    stop();
    if (location.protocol === 'file:') throw new Error('请通过 HTTPS 网页或本地服务器开启手势。');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
      throw new Error('请用支持摄像头的浏览器打开 HTTPS 网页。');
    const job = active = {video};
    const canceled = new Promise((resolve,reject) => {
      job.cancel = () => reject(new DOMException('已关闭摄像头','AbortError'));
    });
    // Some embedded browsers throw synchronously before the first wait().
    canceled.catch(() => {});
    const wait = promise => Promise.race([promise,canceled]);
    const disconnect = () => {
      if (active !== job) return;
      stop();
      onUpdate({gesture:'none',x:.5,y:.5,error:'手势识别已中断，请重新开启摄像头。'});
    };
    let phase = 'camera';
    try {
      const result = navigator.mediaDevices.getUserMedia({
        video:{facingMode:{ideal:'user'},width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}},
        audio:false
      }).then(stream => {
        if (active !== job) stream.getTracks().forEach(t => t.stop());
        else job.stream = stream;
      });
      await wait(result);
      if (active !== job) return;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = job.stream;
      job.stream.getVideoTracks()[0].addEventListener('ended',disconnect,{once:true});
      await wait(video.play());
      if (active !== job) return;
      phase = 'model';
      const timeout = new Promise((resolve,reject) => {
        job.deadline = setTimeout(() => reject(new Error('timeout')),75000);
      });
      await wait(Promise.race([model(job),timeout]));
      clearTimeout(job.deadline);
      if (active !== job) return;
    } catch(e) {
      if (active !== job) throw new DOMException('已关闭摄像头','AbortError');
      stop();
      throw new Error(phase === 'camera' ? cameraMessage(e) :
        '手势模型加载失败，请检查网络或换用新版浏览器。');
    }
    const update = tracker();
    let previousTime = -1, next = 0;
    function frame() {
      if (active !== job) return;
      const now = performance.now();
      if (!document.hidden && !window.Forest?.dragging && now >= next && video.readyState >= 2 &&
          video.videoWidth && video.videoHeight && video.currentTime !== previousTime) {
        previousTime = video.currentTime;
        let hands;
        try { hands = job.detector.detectForVideo(video,now).landmarks; }
        catch { disconnect(); return; }
        // Throttle inference to ~14 Hz, leaving time to render on slower devices.
        next = now + Math.max(70,(performance.now()-now)*2.3);
        onUpdate(update(hands,video.videoWidth/video.videoHeight));
      }
      if (active === job) job.frame = requestAnimationFrame(frame);
    }
    job.frame = requestAnimationFrame(frame);
  }
  window.addEventListener('pagehide',stop);
  window.HandsInput = {start,stop};
})();
