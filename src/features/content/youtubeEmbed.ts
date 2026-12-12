import { youtubeIdIsValid } from '@/services/flatv/catalog';

export interface YouTubePlayerProps {
  videoId: string;
  onError: () => void;
}

/** Player oficial, sem autoplay, com todos os controles e comunicação de falha. */
export function youtubePlayerHtml(videoId: string, origin: string): string {
  if (!youtubeIdIsValid(videoId)) throw new Error('INVALID_YOUTUBE_ID');
  const safeOrigin = JSON.stringify(new URL(origin).origin);
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><style>html,body,#player{margin:0;width:100%;height:100%;background:#000;overflow:hidden}</style></head><body><div id="player"></div><script>
  function reportError(){var message={source:'flamengo-youtube',videoId:'${videoId}',error:true};
    if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify(message));
    else window.parent.postMessage(message,${safeOrigin});}
  window.onYouTubeIframeAPIReady=function(){new YT.Player('player',{width:'100%',height:'100%',videoId:'${videoId}',
    playerVars:{playsinline:1,origin:${safeOrigin}},events:{onError:reportError}});};
  var script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.onerror=reportError;document.head.appendChild(script);
  </script></body></html>`;
}
