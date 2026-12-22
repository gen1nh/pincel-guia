module.exports = {
  ci: {
    collect: {
      startServerCommand:
        'PORT=4185 HOST=127.0.0.1 node build/preview-vercel.mjs',
      startServerReadyPattern: 'preview-vercel',
      url: [
        'http://127.0.0.1:4185/',
        'http://127.0.0.1:4185/academia',
        'http://127.0.0.1:4185/academia/trilha',
        'http://127.0.0.1:4185/misturar-tintas',
        'http://127.0.0.1:4185/academia/cursos/fundamentos/prep',
        'http://127.0.0.1:4185/laboratorio',
        'http://127.0.0.1:4185/encontrar-cores',
        'http://127.0.0.1:4185/estilos-ia',
        'http://127.0.0.1:4185/cel-shading',
        'http://127.0.0.1:4185/meu-atelie',
        'http://127.0.0.1:4185/buscar',
        'http://127.0.0.1:4185/orcamento',
      ],
      // Mediana de 3 rodadas por rota: uma rodada só oscila mais que a
      // margem do limiar (CI mediu 0,79 contra 0,8 em /encontrar-cores
      // mesmo após otimização real da rota). Limiar intacto em 0,8.
      numberOfRuns: 3,
      settings: {
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        chromeFlags: '--headless --no-sandbox',
      },
    },
    assert: {
      assertMatrix: [
        {
          matchingUrlPattern: '.*',
          assertions: {
            'categories:performance': ['error', { minScore: 0.8 }],
            'categories:accessibility': ['error', { minScore: 0.9 }],
            'categories:best-practices': ['error', { minScore: 0.9 }],
          },
        },
        {
          matchingUrlPattern:
            '^http://127\\.0\\.0\\.1:4185/(?!meu-atelie$|buscar$).*',
          assertions: {
            'categories:seo': ['error', { minScore: 0.9 }],
          },
        },
      ],
    },
    upload: { target: 'filesystem', outputDir: 'lighthouse-reports' },
  },
};
