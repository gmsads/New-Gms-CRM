// The company's pictures on quotations and invoices, and the space each one gets there.

/** place: width and height on an A4 page, in screen pixels (96 to an inch). save: the size the picture is kept at. */
export const DOC_IMAGES = {
  logoUrl: { place: [190, 64], save: [900, 300] },
  authorizedSignatureUrl: { place: [200, 60], save: [800, 240], paper: true },
  sealUrl: { place: [84, 84], save: [500, 500], paper: true },
  watermarkUrl: { place: [420, 420], save: [800, 800] },
};

/** How an upload for this place is prepared. */
export const uploadOptions = (field, removeWhite = Boolean(DOC_IMAGES[field].paper)) => ({
  maxWidth: DOC_IMAGES[field].save[0], maxHeight: DOC_IMAGES[field].save[1], trim: true, fit: true, removeWhite,
});

/** A saved quotation's company details without its old copy of the pictures, so it shows the current ones. */
export const withoutPictures = (snapshot) => {
  const rest = { ...snapshot };
  for (const field of [...Object.keys(DOC_IMAGES), 'signatureUrl', 'hiddenImages']) delete rest[field];
  return rest;
};

/** The pictures to print. One switched off in settings is left out; without a logo of their own, the built-in one shows. */
export const docImages = (company = {}) => {
  const off = Array.isArray(company.hiddenImages) ? company.hiddenImages : [];
  const shown = (field, src) => (off.includes(field) ? '' : src || '');
  return {
    logo: shown('logoUrl', company.logoUrl || '/logo.png'),
    signature: shown('authorizedSignatureUrl', company.authorizedSignatureUrl || company.signatureUrl),
    seal: shown('sealUrl', company.sealUrl),
    watermarkImage: shown('watermarkUrl', company.watermarkUrl),
  };
};
