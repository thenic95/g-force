import {clamp} from './engine.js';

// The rendered track, front wheel sounds and rear wheel sounds share this pitch.
export const tieCount=length=>clamp(Math.round(length/1.26),4,2700);
export const tiePitch=length=>length/tieCount(length);
