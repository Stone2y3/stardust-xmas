(() => {
  "use strict";
  // Loop the supplied MP3 from its edited start, 00:48 in the original.
  const song=document.getElementById("soundtrack");
  song.volume=.68;
  window.Carol={
    async start(){
      if(song.error)song.load();
      await song.play();
    },
    stop(){song.pause()}
  };
})();
