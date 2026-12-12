import React from "react";
import FigureLibrary from "./FigureLibrary.jsx";

export default function FigureShelf({ openFigure, openLibrary, notify }) {
  return (
    <FigureLibrary
      compact
      query=""
      resume={openFigure}
      openLibrary={openLibrary}
      notify={notify}
      discover={openLibrary}
      clear={() => {}}
    />
  );
}
