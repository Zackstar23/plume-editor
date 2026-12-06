// User options that persist across restarts (saved with the session).

export type Theme = 'system' | 'light' | 'dark';

export interface Options {
  theme: Theme;
  wrap: boolean;
  ws: boolean;
  minimap: boolean;
  column: boolean;
  explorer: boolean;
  font: number;
  dir: string;
  hidden: boolean;
  fcase: boolean;
  fword: boolean;
  frx: boolean;
}

export const O: Options = {
  theme: 'system', wrap: false, ws: false, minimap: true, column: false, explorer: false,
  font: 14, dir: '~', hidden: false, fcase: false, fword: false, frx: false,
};

export const SESSION_KEY = 'plume.session.v1';
export const RUN_KEY = 'plume.run.v1';
