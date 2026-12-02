export type CatalogGif = { gifId: string; name: string; type: "image/gif" };
export const giphyId = (id: string) =>
	/^giphy-([A-Za-z0-9]{1,64})$/.exec(id)?.[1];
export const commonsId = (id: string) =>
	/^commons-([1-9]\d{0,10})$/.exec(id)?.[1];
export const gifPath = (id: string) =>
	giphyId(id)
		? `/gifs/giphy/${giphyId(id)}`
		: commonsId(id)
			? `/gifs/commons/${commonsId(id)}`
			: `/gifs/noto/${id}`;
export const gifOriginUrl = (id: string, preview = false) =>
	`https://fonts.gstatic.com/s/e/notoemoji/latest/${id}/${preview ? "512.webp" : "512.gif"}`;
export const validGifId = (id: string) =>
	/^(?:[0-9a-f]{2,6}_){0,9}[0-9a-f]{2,6}$/.test(id);

export function gifCredit(path: string) {
	const giphy = /^\/gifs\/giphy\/([A-Za-z0-9]{1,64})$/.exec(path)?.[1];
	if (giphy)
		return {
			label: "Powered by GIPHY",
			url: `https://giphy.com/gifs/${giphy}`,
		};
	const page = /^\/gifs\/commons\/([1-9]\d{0,10})$/.exec(path)?.[1];
	if (page)
		return {
			label: "Wikimedia · source and license",
			url: `https://commons.wikimedia.org/?curid=${page}`,
		};
	if (path.startsWith("/gifs/noto/"))
		return {
			label: "Google Noto · CC BY 4.0",
			url: "https://googlefonts.github.io/noto-emoji-files/?view=docs",
		};
}
