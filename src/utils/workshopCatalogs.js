// The two lists that the shop keeps, with their words and how each one is saved. Both have the same shape.
import { createMaterial, deleteMaterial, listMaterialsForAdmin, updateMaterial } from "../services/materialsService";
import { createTermination, deleteTermination, listTerminations, updateTermination } from "../services/terminationsService";

export const CATALOGS = {
  material: {
    title: "Material",
    items: "materiales",
    icon: "box",
    add: "Agregar material",
    edit: "Editar material",
    example: "Ej: Vinil mate",
    exists: "Ya existe un material con ese nombre en esta área.",
    empty: { title: "Todavía no hay materiales", text: "Agrega los que Diseño elige para cada archivo." },
    list: listMaterialsForAdmin,
    create: createMaterial,
    update: updateMaterial,
    remove: deleteMaterial,
  },
  termination: {
    title: "Terminación",
    items: "terminaciones",
    icon: "scissors",
    add: "Agregar terminación",
    edit: "Editar terminación",
    example: "Ej: Laminado mate",
    exists: "Ya existe una terminación con ese nombre en esta área.",
    empty: { title: "Todavía no hay terminaciones", text: "Agrega las que Diseño elige para cada archivo." },
    list: listTerminations,
    create: createTermination,
    update: updateTermination,
    remove: deleteTermination,
  },
};
