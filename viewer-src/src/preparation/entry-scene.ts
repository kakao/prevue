import { daemonText, phrase } from '../runtime/strings';
import { mountScene, type SceneRequest } from './scene';

export { handoffMs } from './scene';
export const createScene = (initial: SceneRequest) => mountScene({ phrase, daemonText }, initial);
