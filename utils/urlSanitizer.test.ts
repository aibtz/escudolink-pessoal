import { describe, it, expect } from 'vitest';
import { sanitizeUrl } from './urlSanitizer';

describe('sanitizeUrl', () => {
  describe('Limpeza básica de parâmetros e normalização', () => {
    it('remove trackers conhecidos e prefixos e ordena os parâmetros restantes', () => {
      const input =
        'https://exemplo.com.br/produto?z=2&utm_source=ig&fbclid=abc&pk_campaign=1&a=1&gclid=xyz';
      const result = sanitizeUrl(input);

      expect(result.finalUrl).toBe('https://exemplo.com.br/produto?a=1&z=2');
      expect(result.removedParamsCount).toBe(4);
      expect(result.wasUnwrapped).toBe(false);
      expect(result.unwrappedChain).toEqual(['https://exemplo.com.br/produto?a=1&z=2']);
    });

    it('retorna a URL original sem quebrar para protocolos não HTTP ou inválidos', () => {
      expect(sanitizeUrl('javascript:alert(1)').finalUrl).toBe('javascript:alert(1)');
      expect(sanitizeUrl('nao-e-uma-url').finalUrl).toBe('nao-e-uma-url');
    });
  });

  describe('Proteção contra falso positivo em buscas', () => {
    it('não desaninha parâmetro q= em buscas normais do Google', () => {
      const input = 'https://www.google.com/search?q=https://exemplo.com.br&utm_source=teste';
      const result = sanitizeUrl(input);

      expect(result.wasUnwrapped).toBe(false);
      expect(result.finalUrl).toBe('https://www.google.com/search?q=https%3A%2F%2Fexemplo.com.br');
      expect(result.removedParamsCount).toBe(1);
    });

    it('não desaninha buscas em outros hosts listados (ex: DuckDuckGo, Bing)', () => {
      const input = 'https://duckduckgo.com/?q=https%3A%2F%2Fexemplo.com.br&utm_medium=web';
      const result = sanitizeUrl(input);

      expect(result.wasUnwrapped).toBe(false);
      expect(result.finalUrl).toBe('https://duckduckgo.com/?q=https%3A%2F%2Fexemplo.com.br');
    });
  });

  describe('Redirecionamentos do Google (/url e /imgres)', () => {
    it('extrai e limpa o destino em /url?q=', () => {
      const input =
        'https://www.google.com/url?q=https%3A%2F%2Fexemplo.com.br%2Fpromo%3Futm_source%3Dgoogle%26fbclid%3D123&sa=D';
      const result = sanitizeUrl(input);

      expect(result.wasUnwrapped).toBe(true);
      expect(result.finalUrl).toBe('https://exemplo.com.br/promo');
      expect(result.removedParamsCount).toBe(2);
      expect(result.unwrappedChain).toHaveLength(2);
    });

    it('extrai o destino em /imgres?imgurl=', () => {
      const input =
        'https://www.google.com.br/imgres?imgurl=https%3A%2F%2Fcdn.exemplo.com.br%2Ffoto.jpg%3Futm_id%3D9&w=800';
      const result = sanitizeUrl(input);

      expect(result.wasUnwrapped).toBe(true);
      expect(result.finalUrl).toBe('https://cdn.exemplo.com.br/foto.jpg');
      expect(result.removedParamsCount).toBe(1);
    });
  });

  describe('Duplo encode', () => {
    it('decodifica URLs duplamente codificadas em parâmetros de redirecionamento', () => {
      const doubleEncoded = encodeURIComponent(
        encodeURIComponent('https://exemplo.com.br/alvo?utm_campaign=black&id=10')
      );
      const input = `https://tracker.exemplo.net/go?url=${doubleEncoded}`;
      const result = sanitizeUrl(input);

      expect(result.wasUnwrapped).toBe(true);
      expect(result.finalUrl).toBe('https://exemplo.com.br/alvo?id=10');
      expect(result.removedParamsCount).toBe(1);
    });

    it('lida com percent-encoding malformado sem lançar URIError', () => {
  const input = 'https://tracker.exemplo.net/go?url=%E0%A4%A';
  const result = sanitizeUrl(input);

  expect(result.wasUnwrapped).toBe(false);
  expect(result.finalUrl).toContain('%EF%BF%BD');
});

it('garante limpeza e ordenação no último salto ao atingir maxDepth', () => {
  const leaf = 'https://destino-final.com/pagina?z=2&utm_source=email&a=1&gclid=999';
  const hop1 = `https://hop1.com/?redirect=${encodeURIComponent(leaf)}`;
  const result = sanitizeUrl(hop1, { maxDepth: 1 });

  expect(result.wasUnwrapped).toBe(true);
  expect(result.finalUrl).toBe('https://destino-final.com/pagina?a=1&z=2');
  expect(result.removedParamsCount).toBe(2);
});

    it('respeita unwrapRedirects: false mantendo apenas a limpeza da URL atual', () => {
      const input =
        'https://l.facebook.com/l.php?u=https%3A%2F%2Fexemplo.com.br&utm_source=fb';
      const result = sanitizeUrl(input, { unwrapRedirects: false });

      expect(result.wasUnwrapped).toBe(false);
      expect(result.removedParamsCount).toBe(1);
      expect(result.finalUrl).toBe('https://l.facebook.com/l.php?u=https%3A%2F%2Fexemplo.com.br');
    });
  });
});