import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/** 外部行情 API 代理（解决浏览器 CORS；dev / preview 均生效） */
const proxy: Record<string, ProxyOptions> = {
  // 东方财富日K接口（A股）——主节点
  '/api/eastmoney': {
    target: 'https://push2his.eastmoney.com',
    changeOrigin: true,
    secure: true,
    rewrite: (p) => p.replace(/^\/api\/eastmoney/, ''),
    headers: { Referer: 'https://quote.eastmoney.com/' },
  },
  // 东方财富备用节点（主节点偶发断连时由 RealDataSource 轮换）
  '/api/em-alt': {
    target: 'https://33.push2his.eastmoney.com',
    changeOrigin: true,
    secure: true,
    rewrite: (p) => p.replace(/^\/api\/em-alt/, ''),
    headers: { Referer: 'https://quote.eastmoney.com/' },
  },
  '/api/em-alt2': {
    target: 'https://28.push2his.eastmoney.com',
    changeOrigin: true,
    secure: true,
    rewrite: (p) => p.replace(/^\/api\/em-alt2/, ''),
    headers: { Referer: 'https://quote.eastmoney.com/' },
  },
  '/api/em-alt3': {
    target: 'https://7.push2his.eastmoney.com',
    changeOrigin: true,
    secure: true,
    rewrite: (p) => p.replace(/^\/api\/em-alt3/, ''),
    headers: { Referer: 'https://quote.eastmoney.com/' },
  },
  // Yahoo Finance chart 接口（美股 / 港股 / 日经）
  '/api/yahoo': {
    target: 'https://query1.finance.yahoo.com',
    changeOrigin: true,
    secure: true,
    rewrite: (p) => p.replace(/^\/api\/yahoo/, ''),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    },
  },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy,
  },
  preview: {
    port: 4173,
    host: true,
    proxy,
  },
});
