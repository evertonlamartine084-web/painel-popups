/** Sites atendidos. Os IDs vêm do GTM e não mudam entre publicações. */
export const MARCAS = {
  bo: { nome: 'Bingo Online', sigla: 'BO', cor: '#F4501E', dominios: ['bingoonline.club'],
    conta: '6218184124', container: '253859588', gtm: 'GTM-TX8NFTGC', gatilhoLogado: '50', gatilhoPix: '8' },
  pb: { nome: 'PixBingo', sigla: 'PB', cor: '#7C3AED', dominios: ['pixbingobr.club', 'pixbingobr.com', 'pixbingobr.app'],
    conta: '6306191394', container: '226181444', gtm: 'GTM-WPN4ZPJ4', gatilhoLogado: '95', gatilhoPix: '31' },
  so: { nome: 'Show Online', sigla: 'SO', cor: '#1D4ED8', dominios: ['showonline.club', 'showonline.app'],
    conta: '6327384439', container: '237091889', gtm: 'GTM-WSG5X3BP', gatilhoLogado: '209', gatilhoPix: '143' },
  sp: { nome: 'Showpix', sigla: 'SP', cor: '#C026D3', dominios: ['showpix.club'],
    conta: '6218184124', container: '247527538', gtm: 'GTM-W2KPPQZZ', gatilhoLogado: '84', gatilhoPix: '18' },
};
export const NOME_GATILHO_LOGADO = 'Dom Ready - Logado';
export const NOME_GATILHO_PIX = 'QRcode gerado';
