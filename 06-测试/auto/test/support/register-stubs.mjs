// 通过 --import 在测试进程启动时注册 loader hook。
// runner 会为每个测试文件加：node --import <本文件> --test ...
import { register } from 'node:module';

register('./stubs/hooks.mjs', import.meta.url);
