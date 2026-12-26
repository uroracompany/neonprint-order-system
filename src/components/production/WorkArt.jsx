// The first look of a file of Producción, in the frame of its card. `thumbnails`: useProductionThumbnails.
import { useCallback, useMemo } from "react";
import DesignerFileThumb from "../designer/DesignerFileThumb";

export default function WorkArt({ file, thumbnails }) {
  const { filename: name, url, order_file_id: id } = file;
  const size = file.order_files?.size_bytes;
  const drawn = useMemo(() => ({ name, url, orderFile: { id, size_bytes: size } }), [id, name, size, url]);
  const { add } = thumbnails;
  const keep = useCallback((_, thumbnail) => add(id, thumbnail), [add, id]);
  const saved = thumbnails.get(id);
  if (!saved && !thumbnails.ready) return <span className="designer-file-thumbnail"><span className="designer-file-skeleton" /></span>;
  return <DesignerFileThumb file={drawn} thumbnail={saved} onGenerated={keep} />;
}
