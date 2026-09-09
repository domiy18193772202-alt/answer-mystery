import Taro from '@tarojs/taro';
import type { KeyValueStorage } from '../contracts';

export const taroStorage: KeyValueStorage = {
  get<T>(key: string): T | undefined {
    try {
      const value = Taro.getStorageSync<T>(key);
      return value === '' || value === null ? undefined : value;
    } catch {
      return undefined;
    }
  },
  set<T>(key: string, value: T): void {
    Taro.setStorageSync(key, value);
  },
  remove(key: string): void {
    Taro.removeStorageSync(key);
  },
};
