interface Animation {
  isLoaded: boolean;
  play(): void;
  pause(): void;
  destroy(): void;
  addEventListener(name: 'DOMLoaded' | 'complete' | 'data_failed' | 'error', listener: () => void): void;
}

declare const lottie: {
  loadAnimation(options: {
    container: Element;
    renderer: 'svg';
    loop: boolean;
    autoplay: false;
    animationData: unknown;
  }): Animation;
};
export default lottie;
