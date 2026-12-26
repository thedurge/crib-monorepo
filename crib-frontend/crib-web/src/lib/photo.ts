// Crop a chosen picture to a small square, so it is quick to send and to load.
export async function readPhoto(file: File): Promise<Blob> {
    let image: ImageBitmap
    try {
        image = await createImageBitmap(file)
    } catch {
        throw new Error('That file is not a picture we can open. Try a JPG or PNG.')
    }
    const size = 256
    const side = Math.min(image.width, image.height)
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    canvas
        .getContext('2d')!
        .drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size)
    return new Promise((resolve, reject) =>
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error("That picture couldn't be prepared. Try another."))),
            'image/jpeg',
            0.85,
        ),
    )
}
