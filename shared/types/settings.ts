export type Settings = {
  // HTTP request timeout in seconds; 0 (the default) means no timeout,
  // preserving the pre-settings fetch behavior
  httpTimeoutSec: number,
};

export const defaultSettings: Settings = {
  httpTimeoutSec: 0,
};
