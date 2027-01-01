// AUTO-GENERATED — do not edit. Re-run generate:sdk-types to update.

export const schemaBundle = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$defs": {
    "BatchModelSubmissionBody": {
      "type": "object",
      "properties": {
        "items": {
          "minItems": 1,
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "params": {
                "type": "object",
                "propertyNames": {
                  "type": "string"
                },
                "additionalProperties": {}
              }
            }
          }
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "items",
        "outputs"
      ]
    },
    "ChoiceStep": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "choice"
        },
        "value": {},
        "operator": {
          "$ref": "#/$defs/ComparisonOperator"
        },
        "compareTo": {},
        "then": {
          "minItems": 1,
          "type": "array",
          "items": {
            "$ref": "#/$defs/NestedStep"
          }
        },
        "else": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/NestedStep"
          }
        },
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "value",
        "operator",
        "then"
      ],
      "additionalProperties": false
    },
    "ComparisonOperator": {
      "type": "string",
      "enum": [
        "eq",
        "neq",
        "gt",
        "gte",
        "lt",
        "lte",
        "exists"
      ]
    },
    "CompoundExecuteBody": {
      "type": "object",
      "properties": {
        "parallel": {
          "type": "boolean",
          "const": true
        },
        "items": {
          "minItems": 1,
          "maxItems": 100,
          "type": "array",
          "items": {
            "$ref": "#/$defs/CompoundItem"
          }
        }
      },
      "required": [
        "parallel",
        "items"
      ],
      "additionalProperties": false
    },
    "CompoundItem": {
      "type": "object",
      "properties": {
        "operation": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200
        },
        "params": {},
        "inputFiles": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "$ref": "#/$defs/InputFileItem"
          }
        },
        "outputFormats": {
          "maxItems": 10,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PipelineOutputFormat"
          }
        }
      },
      "required": [
        "operation"
      ],
      "additionalProperties": false
    },
    "ConvertAdvancedOptions": {
      "type": "object",
      "properties": {
        "readColors": {
          "type": "boolean"
        },
        "readNames": {
          "type": "boolean"
        },
        "readMaterials": {
          "type": "boolean"
        },
        "readLayers": {
          "type": "boolean"
        },
        "readProps": {
          "type": "boolean"
        },
        "meshDeflection": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "meshAngle": {
          "$ref": "#/$defs/MeshAngle"
        },
        "meshParallel": {
          "type": "boolean"
        },
        "meshRelative": {
          "type": "boolean"
        },
        "internalVerticesMode": {
          "type": "boolean"
        },
        "controlSurfaceDeflection": {
          "type": "boolean"
        },
        "faceCountThreshold": {
          "type": "integer",
          "minimum": -1,
          "maximum": 500000
        },
        "mergeFaces": {
          "type": "boolean"
        },
        "splitIndices16": {
          "type": "boolean"
        },
        "parallelWrite": {
          "type": "boolean"
        },
        "embedTextures": {
          "type": "boolean"
        },
        "forceUVExport": {
          "type": "boolean"
        },
        "nodeNameFormat": {
          "$ref": "#/$defs/GltfNameFormat"
        },
        "meshNameFormat": {
          "$ref": "#/$defs/GltfNameFormat"
        },
        "transformFormat": {
          "$ref": "#/$defs/GltfTransformFormat"
        },
        "adjustZtoY": {
          "type": "boolean"
        },
        "scale": {
          "$ref": "#/$defs/PositiveScale"
        }
      },
      "additionalProperties": false
    },
    "DefinitionsBody": {
      "type": "object",
      "properties": {
        "names": {
          "minItems": 1,
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        }
      },
      "required": [
        "names"
      ],
      "additionalProperties": false
    },
    "Direction3": {
      "type": "array",
      "prefixItems": [
        {
          "type": "number",
          "minimum": -1000,
          "maximum": 1000
        },
        {
          "type": "number",
          "minimum": -1000,
          "maximum": 1000
        },
        {
          "type": "number",
          "minimum": -1000,
          "maximum": 1000
        }
      ],
      "items": false,
      "minItems": 3,
      "maxItems": 3,
      "$ref": "#/$defs/Point3"
    },
    "DracoCompressionOptions": {
      "type": "object",
      "properties": {
        "useDraco": {
          "type": "boolean"
        },
        "dracoCompressionLevel": {
          "type": "integer",
          "minimum": 0,
          "maximum": 10
        },
        "dracoQuantizePositionBits": {
          "type": "integer",
          "minimum": 0,
          "maximum": 31
        },
        "dracoQuantizeNormalBits": {
          "type": "integer",
          "minimum": 0,
          "maximum": 31
        },
        "dracoQuantizeTexcoordBits": {
          "type": "integer",
          "minimum": 0,
          "maximum": 31
        },
        "dracoQuantizeColorBits": {
          "type": "integer",
          "minimum": 0,
          "maximum": 31
        },
        "dracoQuantizeGenericBits": {
          "type": "integer",
          "minimum": 0,
          "maximum": 31
        },
        "dracoUnifiedQuantization": {
          "type": "boolean"
        }
      },
      "additionalProperties": false
    },
    "DragonCupBody": {
      "type": "object",
      "properties": {
        "params": {
          "$ref": "#/$defs/DragonCupParams"
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "outputs"
      ],
      "additionalProperties": false
    },
    "DragonCupParams": {
      "type": "object",
      "properties": {
        "height": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "radiusBottom": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 30
        },
        "radiusTopOffset": {
          "type": "number",
          "minimum": 0,
          "maximum": 20
        },
        "radiusMidOffset": {
          "type": "number",
          "minimum": 0,
          "maximum": 20
        },
        "rotationTopAngle": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "rotationMidAngle": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "nrSkinCellsVertical": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 30
        },
        "nrSkinCellsHorizontal": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "nrSkinCellDivisionsTop": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 10
        },
        "nrSkinCellDivisionsBottom": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 10
        },
        "skinCellOuterHeight": {
          "type": "number",
          "minimum": -5,
          "maximum": 5
        },
        "skinCellInnerHeight": {
          "type": "number",
          "minimum": -5,
          "maximum": 5
        },
        "skinCellBottomHeight": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 5
        },
        "skinCellTopHeight": {
          "type": "number",
          "minimum": -5,
          "maximum": 5
        },
        "thickness": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 5
        },
        "bottomThickness": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 5
        },
        "precision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "rotation": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "scale": {
          "$ref": "#/$defs/PositiveScale"
        },
        "origin": {
          "$ref": "#/$defs/Point3"
        },
        "direction": {
          "$ref": "#/$defs/Direction3"
        }
      },
      "additionalProperties": false
    },
    "DrawingAnnotatedProduct": {
      "type": "object",
      "properties": {
        "product": {
          "type": "integer",
          "minimum": 0,
          "maximum": 99999
        },
        "instance": {
          "type": "integer",
          "minimum": 0,
          "maximum": 99999
        },
        "addViews": {
          "type": "boolean"
        },
        "notes": {
          "type": "boolean"
        }
      },
      "additionalProperties": false
    },
    "DrawingBalloons": {
      "type": "object",
      "properties": {
        "view": {
          "type": "integer",
          "minimum": 0,
          "maximum": 11
        },
        "section": {
          "type": "string",
          "pattern": "^[A-Z0-9]{1,2}$"
        },
        "items": {
          "minItems": 1,
          "maxItems": 100,
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "item": {
                "type": "string",
                "maxLength": 24,
                "minLength": 1
              },
              "parts": {
                "minItems": 1,
                "maxItems": 10000,
                "type": "array",
                "items": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 9999
                }
              }
            },
            "required": [
              "item",
              "parts"
            ],
            "additionalProperties": false
          }
        }
      },
      "required": [
        "items"
      ],
      "additionalProperties": false
    },
    "DrawingDrawBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "plan": {
          "$ref": "#/$defs/DrawingPlan"
        },
        "planFileId": {
          "type": "string",
          "minLength": 1
        },
        "outputs": {
          "$ref": "#/$defs/DrawingOutputOptions"
        },
        "onlySheets": {
          "$ref": "#/$defs/DrawingOnlySheets"
        },
        "modelFromTask": {
          "type": "string",
          "pattern": "^task_[A-Za-z0-9-]{1,59}$"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "DrawingFlat": {
      "type": "object",
      "properties": {
        "kFactor": {
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "thickness": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "auto": {
          "type": "boolean"
        }
      },
      "additionalProperties": false
    },
    "DrawingFrame": {
      "type": "object",
      "properties": {
        "origin": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "normal": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "direction": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "required": [
        "normal",
        "direction"
      ],
      "additionalProperties": false
    },
    "DrawingHatch": {
      "type": "object",
      "properties": {
        "pattern": {
          "type": "string",
          "enum": [
            "ansi31",
            "ansi32",
            "ansi37",
            "solid"
          ]
        },
        "angle": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "spacing": {
          "type": "number",
          "minimum": 0.5,
          "maximum": 50
        }
      },
      "additionalProperties": false
    },
    "DrawingHoleTable": {
      "type": "object",
      "properties": {
        "rows": {
          "minItems": 1,
          "maxItems": 500,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingHoleTableRow"
          }
        }
      },
      "required": [
        "rows"
      ],
      "additionalProperties": false
    },
    "DrawingHoleTableRow": {
      "type": "object",
      "properties": {
        "tag": {
          "type": "string",
          "maxLength": 24
        },
        "x": {
          "type": "string",
          "maxLength": 24
        },
        "y": {
          "type": "string",
          "maxLength": 24
        },
        "size": {
          "type": "string",
          "maxLength": 120
        },
        "depth": {
          "type": "string",
          "maxLength": 24
        }
      },
      "additionalProperties": false
    },
    "DrawingInspectBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "plan": {
          "$ref": "#/$defs/DrawingPlan"
        },
        "planFileId": {
          "type": "string",
          "minLength": 1
        },
        "modelFromTask": {
          "type": "string",
          "pattern": "^task_[A-Za-z0-9-]{1,59}$"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "DrawingLeftMark": {
      "type": "object",
      "properties": {
        "view": {
          "type": "integer",
          "minimum": 0,
          "maximum": 11
        },
        "callout": {
          "type": "string",
          "maxLength": 24
        },
        "balloon": {
          "type": "string",
          "maxLength": 24
        }
      },
      "required": [
        "view"
      ],
      "additionalProperties": false
    },
    "DrawingOnlySheets": {
      "minItems": 1,
      "maxItems": 500,
      "type": "array",
      "items": {
        "type": "integer",
        "minimum": 0,
        "maximum": 499
      }
    },
    "DrawingOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 3,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "svg",
              "dxf",
              "pdf"
            ]
          }
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "DrawingPartsList": {
      "type": "object",
      "properties": {
        "rows": {
          "minItems": 1,
          "maxItems": 500,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingPartsListRow"
          }
        },
        "alone": {
          "type": "boolean"
        }
      },
      "required": [
        "rows"
      ],
      "additionalProperties": false
    },
    "DrawingPartsListRow": {
      "type": "object",
      "properties": {
        "item": {
          "type": "string",
          "maxLength": 24
        },
        "name": {
          "type": "string",
          "maxLength": 120
        },
        "quantity": {
          "type": "string",
          "maxLength": 24
        },
        "sheet": {
          "type": "string",
          "maxLength": 24
        },
        "product": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000000
        }
      },
      "additionalProperties": false
    },
    "DrawingPlan": {
      "type": "object",
      "properties": {
        "sheet": {
          "$ref": "#/$defs/DrawingSheet"
        },
        "units": {
          "type": "string",
          "enum": [
            "mm",
            "in"
          ]
        },
        "decimals": {
          "type": "integer",
          "minimum": 0,
          "maximum": 4
        },
        "front": {
          "anyOf": [
            {
              "type": "string",
              "const": "annotations"
            },
            {
              "$ref": "#/$defs/DrawingFrame"
            }
          ]
        },
        "parts": {
          "anyOf": [
            {
              "type": "string",
              "const": "all"
            },
            {
              "minItems": 1,
              "maxItems": 10000,
              "type": "array",
              "items": {
                "type": "integer",
                "minimum": 0,
                "maximum": 9999
              }
            }
          ]
        },
        "views": {
          "maxItems": 12,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingView"
          }
        },
        "sections": {
          "maxItems": 6,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingSection"
          }
        },
        "lines": {
          "type": "object",
          "properties": {
            "method": {
              "type": "string",
              "enum": [
                "auto",
                "exact",
                "sight",
                "mesh"
              ]
            }
          },
          "additionalProperties": false
        },
        "titleBlock": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingTitleBlock"
            }
          ]
        },
        "revisions": {
          "maxItems": 12,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingRevision"
          }
        },
        "dimensions": {
          "anyOf": [
            {
              "type": "boolean",
              "const": false
            },
            {
              "type": "string",
              "const": "auto"
            },
            {
              "type": "string",
              "const": "ordinate"
            }
          ]
        },
        "holes": {
          "anyOf": [
            {
              "type": "boolean",
              "const": false
            },
            {
              "type": "string",
              "const": "auto"
            }
          ]
        },
        "holeTable": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingHoleTable"
            }
          ]
        },
        "flat": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "string",
              "const": "auto"
            },
            {
              "$ref": "#/$defs/DrawingFlat"
            }
          ]
        },
        "annotations": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingAnnotatedProduct"
            }
          ]
        },
        "shared": {
          "$ref": "#/$defs/DrawingShared"
        },
        "partsList": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingPartsList"
            }
          ]
        },
        "balloons": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingBalloons"
            }
          ]
        },
        "sheets": {
          "anyOf": [
            {
              "minItems": 1,
              "maxItems": 500,
              "type": "array",
              "items": {
                "$ref": "#/$defs/DrawingSetSheet"
              }
            },
            {
              "$ref": "#/$defs/DrawingSetRule"
            }
          ]
        }
      },
      "additionalProperties": false
    },
    "DrawingRevision": {
      "type": "object",
      "properties": {
        "mark": {
          "type": "string",
          "maxLength": 120
        },
        "date": {
          "type": "string",
          "maxLength": 120
        },
        "by": {
          "type": "string",
          "maxLength": 120
        }
      },
      "additionalProperties": false
    },
    "DrawingScale": {
      "type": "object",
      "properties": {
        "numerator": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "denominator": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        }
      },
      "required": [
        "numerator",
        "denominator"
      ],
      "additionalProperties": false
    },
    "DrawingSection": {
      "type": "object",
      "properties": {
        "label": {
          "type": "string",
          "pattern": "^[A-Z0-9]{1,2}$"
        },
        "frame": {
          "$ref": "#/$defs/DrawingFrame"
        },
        "shownOn": {
          "type": "integer",
          "minimum": 0,
          "maximum": 11
        },
        "hatch": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingHatch"
            }
          ]
        },
        "scale": {
          "$ref": "#/$defs/DrawingScale"
        }
      },
      "required": [
        "label",
        "frame"
      ],
      "additionalProperties": false
    },
    "DrawingSetRule": {
      "type": "object",
      "properties": {
        "auto": {
          "type": "string",
          "enum": [
            "structure",
            "parts",
            "assemblies"
          ]
        },
        "overview": {
          "type": "boolean"
        },
        "turned": {
          "type": "boolean"
        },
        "most": {
          "type": "integer",
          "minimum": 1,
          "maximum": 500
        },
        "depth": {
          "type": "integer",
          "minimum": 1,
          "maximum": 64
        }
      },
      "required": [
        "auto"
      ],
      "additionalProperties": false
    },
    "DrawingSetSheet": {
      "type": "object",
      "properties": {
        "sheet": {
          "$ref": "#/$defs/DrawingSheet"
        },
        "units": {
          "type": "string",
          "enum": [
            "mm",
            "in"
          ]
        },
        "decimals": {
          "type": "integer",
          "minimum": 0,
          "maximum": 4
        },
        "front": {
          "anyOf": [
            {
              "type": "string",
              "const": "annotations"
            },
            {
              "$ref": "#/$defs/DrawingFrame"
            }
          ]
        },
        "parts": {
          "anyOf": [
            {
              "type": "string",
              "const": "all"
            },
            {
              "minItems": 1,
              "maxItems": 10000,
              "type": "array",
              "items": {
                "type": "integer",
                "minimum": 0,
                "maximum": 9999
              }
            }
          ]
        },
        "views": {
          "maxItems": 12,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingView"
          }
        },
        "sections": {
          "maxItems": 6,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingSection"
          }
        },
        "lines": {
          "type": "object",
          "properties": {
            "method": {
              "type": "string",
              "enum": [
                "auto",
                "exact",
                "sight",
                "mesh"
              ]
            }
          },
          "additionalProperties": false
        },
        "titleBlock": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingTitleBlock"
            }
          ]
        },
        "revisions": {
          "maxItems": 12,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingRevision"
          }
        },
        "dimensions": {
          "anyOf": [
            {
              "type": "boolean",
              "const": false
            },
            {
              "type": "string",
              "const": "auto"
            },
            {
              "type": "string",
              "const": "ordinate"
            }
          ]
        },
        "holes": {
          "anyOf": [
            {
              "type": "boolean",
              "const": false
            },
            {
              "type": "string",
              "const": "auto"
            }
          ]
        },
        "holeTable": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingHoleTable"
            }
          ]
        },
        "flat": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "type": "string",
              "const": "auto"
            },
            {
              "$ref": "#/$defs/DrawingFlat"
            }
          ]
        },
        "annotations": {
          "anyOf": [
            {
              "type": "boolean"
            },
            {
              "$ref": "#/$defs/DrawingAnnotatedProduct"
            }
          ]
        },
        "shared": {
          "$ref": "#/$defs/DrawingShared"
        },
        "name": {
          "type": "string",
          "maxLength": 120
        },
        "product": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000000
        },
        "turned": {
          "type": "boolean"
        },
        "pagination": {
          "type": "string",
          "maxLength": 120
        },
        "partsList": {
          "anyOf": [
            {
              "type": "boolean",
              "const": false
            },
            {
              "$ref": "#/$defs/DrawingPartsList"
            }
          ]
        },
        "balloons": {
          "anyOf": [
            {
              "type": "boolean",
              "const": false
            },
            {
              "$ref": "#/$defs/DrawingBalloons"
            }
          ]
        }
      },
      "additionalProperties": false
    },
    "DrawingShared": {
      "type": "object",
      "properties": {
        "views": {
          "maxItems": 12,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingView"
          }
        },
        "marks": {
          "maxItems": 500,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingSharedMark"
          }
        },
        "elsewhere": {
          "maxItems": 500,
          "type": "array",
          "items": {
            "$ref": "#/$defs/DrawingLeftMark"
          }
        },
        "notes": {
          "type": "boolean"
        }
      },
      "additionalProperties": false
    },
    "DrawingSharedMark": {
      "type": "object",
      "properties": {
        "view": {
          "type": "integer",
          "minimum": 0,
          "maximum": 11
        },
        "callout": {
          "type": "string",
          "maxLength": 24
        },
        "balloon": {
          "type": "string",
          "maxLength": 24
        },
        "at": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "centre": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "required": [
        "view",
        "at"
      ],
      "additionalProperties": false
    },
    "DrawingSheet": {
      "type": "object",
      "properties": {
        "size": {
          "anyOf": [
            {
              "type": "string",
              "enum": [
                "A0",
                "A1",
                "A2",
                "A3",
                "A4",
                "ANSI-A",
                "ANSI-B",
                "ANSI-C",
                "ANSI-D",
                "ANSI-E"
              ]
            },
            {
              "type": "object",
              "properties": {
                "width": {
                  "type": "number",
                  "minimum": 50,
                  "maximum": 5000
                },
                "height": {
                  "type": "number",
                  "minimum": 50,
                  "maximum": 5000
                }
              },
              "required": [
                "width",
                "height"
              ],
              "additionalProperties": false
            }
          ]
        },
        "orientation": {
          "type": "string",
          "enum": [
            "landscape",
            "portrait"
          ]
        },
        "projection": {
          "type": "string",
          "enum": [
            "first-angle",
            "third-angle"
          ]
        },
        "scale": {
          "anyOf": [
            {
              "type": "string",
              "enum": [
                "fill",
                "auto"
              ]
            },
            {
              "$ref": "#/$defs/DrawingScale"
            }
          ]
        }
      },
      "additionalProperties": false
    },
    "DrawingTitleBlock": {
      "type": "object",
      "properties": {
        "title": {
          "type": "string",
          "maxLength": 120
        },
        "number": {
          "type": "string",
          "maxLength": 120
        },
        "material": {
          "type": "string",
          "maxLength": 120
        },
        "revision": {
          "type": "string",
          "maxLength": 120
        },
        "date": {
          "type": "string",
          "maxLength": 120
        },
        "drawnBy": {
          "type": "string",
          "maxLength": 120
        },
        "checkedBy": {
          "type": "string",
          "maxLength": 120
        },
        "approvedBy": {
          "type": "string",
          "maxLength": 120
        },
        "documentType": {
          "type": "string",
          "maxLength": 120
        },
        "company": {
          "type": "string",
          "maxLength": 120
        },
        "finish": {
          "type": "string",
          "maxLength": 120
        },
        "custom": {
          "maxItems": 6,
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "caption": {
                "type": "string",
                "maxLength": 120,
                "minLength": 1
              },
              "value": {
                "type": "string",
                "maxLength": 120
              }
            },
            "required": [
              "caption"
            ],
            "additionalProperties": false
          }
        },
        "sheet": {
          "type": "string",
          "maxLength": 24
        },
        "quantity": {
          "type": "string",
          "maxLength": 24
        }
      },
      "additionalProperties": false
    },
    "DrawingView": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "enum": [
            "front",
            "top",
            "bottom",
            "left",
            "right",
            "back",
            "isometric"
          ]
        },
        "frame": {
          "$ref": "#/$defs/DrawingFrame"
        },
        "saved": {
          "type": "string",
          "maxLength": 120,
          "minLength": 1
        },
        "hiddenLines": {
          "type": "boolean"
        },
        "smoothEdges": {
          "type": "boolean"
        },
        "scale": {
          "$ref": "#/$defs/DrawingScale"
        },
        "caption": {
          "type": "string",
          "maxLength": 120
        }
      },
      "additionalProperties": false
    },
    "ExecuteBody": {
      "type": "object",
      "properties": {
        "operation": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200
        },
        "params": {}
      },
      "required": [
        "operation"
      ],
      "additionalProperties": false
    },
    "FileUploadBody": {
      "type": "object",
      "properties": {
        "filename": {
          "type": "string",
          "minLength": 1,
          "maxLength": 255
        },
        "contentType": {
          "type": "string",
          "minLength": 1,
          "maxLength": 255
        },
        "bytes": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 1073741824
        },
        "sha256": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128
        }
      },
      "required": [
        "filename",
        "contentType",
        "bytes"
      ],
      "additionalProperties": false
    },
    "GltfNameFormat": {
      "type": "string",
      "enum": [
        "empty",
        "product",
        "instance",
        "instanceOrProduct",
        "productOrInstance",
        "productAndInstance",
        "productAndInstanceAndOcaf"
      ]
    },
    "GltfTransformFormat": {
      "type": "string",
      "enum": [
        "compact",
        "mat4",
        "trs"
      ]
    },
    "InnerPipelineStep": {
      "type": "object",
      "properties": {
        "operation": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200
        },
        "params": {},
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "operation",
        "params"
      ],
      "additionalProperties": false
    },
    "InnermostChoiceStep": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "choice"
        },
        "value": {},
        "operator": {
          "type": "string",
          "enum": [
            "eq",
            "neq",
            "gt",
            "gte",
            "lt",
            "lte",
            "exists"
          ]
        },
        "compareTo": {},
        "then": {
          "minItems": 1,
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnerPipelineStep"
          }
        },
        "else": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnerPipelineStep"
          }
        },
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "value",
        "operator",
        "then"
      ],
      "additionalProperties": false
    },
    "InnermostMapStep": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "map"
        },
        "items": {},
        "steps": {
          "minItems": 1,
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnerPipelineStep"
          }
        },
        "reduce": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnerPipelineStep"
          }
        },
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "items",
        "steps"
      ],
      "additionalProperties": false
    },
    "InnermostStep": {
      "anyOf": [
        {
          "$ref": "#/$defs/InnermostMapStep"
        },
        {
          "$ref": "#/$defs/InnermostChoiceStep"
        },
        {
          "$ref": "#/$defs/InnerPipelineStep"
        }
      ]
    },
    "InputFileItem": {
      "type": "object",
      "properties": {
        "fileId": {
          "type": "string",
          "minLength": 1
        },
        "role": {
          "type": "string",
          "minLength": 1,
          "maxLength": 255
        }
      },
      "required": [
        "fileId",
        "role"
      ],
      "additionalProperties": false
    },
    "LengthUnit": {
      "type": "string",
      "enum": [
        "mm",
        "cm",
        "m",
        "in"
      ]
    },
    "MachiningCarve": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "carve"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "lines": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningLine"
          }
        },
        "depth": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "stepOver": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "wallAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 179
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional",
            "either"
          ]
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "lines"
      ],
      "additionalProperties": false
    },
    "MachiningChamfer": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "chamfer"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "width": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "below": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "lines": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningLine"
          }
        },
        "side": {
          "type": "string",
          "enum": [
            "on",
            "left",
            "right"
          ]
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional",
            "either"
          ]
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "width"
      ],
      "additionalProperties": false
    },
    "MachiningChange": {
      "type": "object",
      "properties": {
        "operation": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "skip": {
          "type": "boolean"
        },
        "feedShare": {
          "type": "number",
          "minimum": 0.01,
          "maximum": 10
        },
        "speedShare": {
          "type": "number",
          "minimum": 0.01,
          "maximum": 10
        }
      },
      "required": [
        "operation"
      ],
      "additionalProperties": false
    },
    "MachiningCutter": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "number": {
          "type": "integer",
          "minimum": 1,
          "maximum": 99999
        },
        "tip": {
          "$ref": "#/$defs/MachiningTip"
        },
        "cuttingLength": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "neck": {
          "type": "object",
          "properties": {
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "length": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "diameter",
            "length"
          ],
          "additionalProperties": false
        },
        "shank": {
          "type": "object",
          "properties": {
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "length": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "diameter",
            "length"
          ],
          "additionalProperties": false
        },
        "holder": {
          "minItems": 1,
          "maxItems": 32,
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "diameter": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 10000
              },
              "length": {
                "type": "number",
                "exclusiveMinimum": 0,
                "maximum": 10000
              }
            },
            "required": [
              "diameter",
              "length"
            ],
            "additionalProperties": false
          }
        },
        "flutes": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100
        },
        "plunges": {
          "type": "boolean"
        },
        "material": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "life": {
          "type": "number",
          "minimum": 0.01,
          "maximum": 1000000
        }
      },
      "required": [
        "name",
        "tip"
      ],
      "additionalProperties": false
    },
    "MachiningDialect": {
      "type": "object",
      "properties": {
        "language": {
          "type": "string",
          "enum": [
            "linuxCnc",
            "fanucLike"
          ]
        },
        "wholeNumbers": {
          "type": "string",
          "enum": [
            "units",
            "steps"
          ]
        },
        "steps": {
          "type": "object",
          "properties": {
            "mm": {
              "type": "object",
              "properties": {
                "length": {
                  "type": "number",
                  "minimum": 0.000001,
                  "maximum": 10
                },
                "feed": {
                  "type": "number",
                  "minimum": 0.000001,
                  "maximum": 10
                },
                "turnFeed": {
                  "type": "number",
                  "minimum": 0.000001,
                  "maximum": 10
                }
              },
              "additionalProperties": false
            },
            "in": {
              "type": "object",
              "properties": {
                "length": {
                  "type": "number",
                  "minimum": 0.000001,
                  "maximum": 10
                },
                "feed": {
                  "type": "number",
                  "minimum": 0.000001,
                  "maximum": 10
                },
                "turnFeed": {
                  "type": "number",
                  "minimum": 0.000001,
                  "maximum": 10
                }
              },
              "additionalProperties": false
            },
            "angle": {
              "type": "number",
              "minimum": 0.000001,
              "maximum": 10
            }
          },
          "additionalProperties": false
        },
        "peckClearance": {
          "type": "number",
          "minimum": 0,
          "maximum": 100
        },
        "coolant": {
          "type": "object",
          "propertyNames": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          },
          "additionalProperties": {
            "type": "object",
            "properties": {
              "on": {
                "type": "string",
                "minLength": 1,
                "maxLength": 200,
                "pattern": "^[ -~]+$"
              },
              "off": {
                "type": "string",
                "minLength": 1,
                "maxLength": 200,
                "pattern": "^[ -~]+$"
              }
            },
            "required": [
              "on",
              "off"
            ],
            "additionalProperties": false
          }
        },
        "decimals": {
          "type": "object",
          "properties": {
            "mm": {
              "type": "object",
              "properties": {
                "length": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 9
                },
                "feed": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 9
                }
              },
              "additionalProperties": false
            },
            "in": {
              "type": "object",
              "properties": {
                "length": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 9
                },
                "feed": {
                  "type": "integer",
                  "minimum": 0,
                  "maximum": 9
                }
              },
              "additionalProperties": false
            }
          },
          "additionalProperties": false
        },
        "keepsPoint": {
          "type": "boolean"
        },
        "straightRapids": {
          "type": "boolean"
        },
        "lineStep": {
          "type": "integer",
          "minimum": 0,
          "maximum": 99999
        },
        "lineEnd": {
          "type": "string",
          "enum": [
            "lf",
            "crLf"
          ]
        },
        "start": {
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200,
            "pattern": "^[ -~]+$"
          }
        },
        "beforeChange": {
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200,
            "pattern": "^[ -~]+$"
          }
        },
        "end": {
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200,
            "pattern": "^[ -~]+$"
          }
        },
        "rigidTapping": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200,
          "pattern": "^[ -~]+$"
        }
      },
      "required": [
        "language"
      ],
      "additionalProperties": false
    },
    "MachiningDrill": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "drill"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "holes": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningHole"
          }
        },
        "peck": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "chipBreak": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "dwell": {
          "type": "number",
          "minimum": 0,
          "maximum": 86400
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "holes"
      ],
      "additionalProperties": false
    },
    "MachiningEngrave": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "engrave"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "lines": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningLine"
          }
        },
        "depth": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "lines",
        "depth"
      ],
      "additionalProperties": false
    },
    "MachiningFixture": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "holds": {
          "type": "boolean"
        }
      },
      "additionalProperties": false
    },
    "MachiningFollow": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "follow"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "lines": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningLine"
          }
        },
        "side": {
          "type": "string",
          "enum": [
            "on",
            "left",
            "right"
          ]
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "followLoad": {
          "type": "boolean"
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "leave": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "tabs": {
          "type": "object",
          "properties": {
            "width": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "height": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "count": {
              "type": "integer",
              "minimum": 1,
              "maximum": 1000
            },
            "places": {
              "minItems": 1,
              "maxItems": 1000,
              "type": "array",
              "items": {
                "type": "array",
                "prefixItems": [
                  {
                    "type": "number",
                    "minimum": -10000,
                    "maximum": 10000
                  },
                  {
                    "type": "number",
                    "minimum": -10000,
                    "maximum": 10000
                  }
                ],
                "items": false,
                "minItems": 2,
                "maxItems": 2
              }
            }
          },
          "required": [
            "width",
            "height"
          ],
          "additionalProperties": false
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "lines"
      ],
      "additionalProperties": false
    },
    "MachiningFrame": {
      "type": "object",
      "properties": {
        "origin": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "normal": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "direction": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "required": [
        "origin",
        "normal",
        "direction"
      ],
      "additionalProperties": false
    },
    "MachiningHole": {
      "type": "object",
      "properties": {
        "at": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 2,
          "maxItems": 2
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        }
      },
      "required": [
        "at",
        "top",
        "bottom"
      ],
      "additionalProperties": false
    },
    "MachiningLine": {
      "type": "object",
      "properties": {
        "points": {
          "minItems": 2,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "array",
            "prefixItems": [
              {
                "type": "number",
                "minimum": -10000,
                "maximum": 10000
              },
              {
                "type": "number",
                "minimum": -10000,
                "maximum": 10000
              }
            ],
            "items": false,
            "minItems": 2,
            "maxItems": 2
          }
        },
        "closed": {
          "type": "boolean"
        }
      },
      "required": [
        "points"
      ],
      "additionalProperties": false
    },
    "MachiningMachine": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "threeAxis"
        },
        "unit": {
          "type": "string",
          "enum": [
            "mm",
            "cm",
            "m",
            "in",
            "ft"
          ]
        },
        "travel": {
          "type": "object",
          "properties": {
            "x": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 2,
              "maxItems": 2
            },
            "y": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 2,
              "maxItems": 2
            },
            "z": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 2,
              "maxItems": 2
            }
          },
          "required": [
            "x",
            "y",
            "z"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1000000
            },
            {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1000000
            },
            {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "acceleration": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1000000
            },
            {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1000000
            },
            {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 1000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "rapidFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "straightRapids": {
          "type": "boolean"
        },
        "rounding": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "spindle": {
          "type": "object",
          "properties": {
            "speed": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": 0,
                  "maximum": 1000000
                },
                {
                  "type": "number",
                  "minimum": 1,
                  "maximum": 1000000
                }
              ],
              "items": false,
              "minItems": 2,
              "maxItems": 2
            },
            "power": {
              "type": "number",
              "minimum": 0.001,
              "maximum": 1000
            },
            "seconds": {
              "type": "number",
              "minimum": 0,
              "maximum": 3600
            }
          },
          "additionalProperties": false
        },
        "rack": {
          "type": "object",
          "properties": {
            "tools": {
              "minItems": 1,
              "maxItems": 1000,
              "type": "array",
              "items": {
                "type": "integer",
                "minimum": 1,
                "maximum": 99999
              }
            },
            "changeSeconds": {
              "type": "number",
              "minimum": 0,
              "maximum": 3600
            }
          },
          "additionalProperties": false
        }
      },
      "required": [
        "type",
        "unit"
      ],
      "additionalProperties": false
    },
    "MachiningMaterial": {
      "type": "object",
      "properties": {
        "material": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "alsoCalled": {
          "minItems": 1,
          "maxItems": 20,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          }
        },
        "tool": {
          "type": "string",
          "enum": [
            "endMill",
            "drill",
            "saw",
            "tap"
          ]
        },
        "toolMaterial": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cuttingSpeed": {
          "anyOf": [
            {
              "type": "number",
              "minimum": 0.1,
              "maximum": 20000
            },
            {
              "minItems": 1,
              "maxItems": 100,
              "type": "array",
              "items": {
                "type": "array",
                "prefixItems": [
                  {
                    "type": "number",
                    "minimum": 0.01,
                    "maximum": 10000
                  },
                  {
                    "type": "number",
                    "minimum": 0.1,
                    "maximum": 20000
                  }
                ],
                "items": false,
                "minItems": 2,
                "maxItems": 2
              }
            }
          ]
        },
        "feedPerTooth": {
          "anyOf": [
            {
              "type": "number",
              "minimum": 0.00001,
              "maximum": 100
            },
            {
              "minItems": 1,
              "maxItems": 100,
              "type": "array",
              "items": {
                "type": "array",
                "prefixItems": [
                  {
                    "type": "number",
                    "minimum": 0.01,
                    "maximum": 10000
                  },
                  {
                    "type": "number",
                    "minimum": 0.00001,
                    "maximum": 100
                  }
                ],
                "items": false,
                "minItems": 2,
                "maxItems": 2
              }
            }
          ]
        },
        "leastFeedPerTooth": {
          "type": "number",
          "minimum": 0.00001,
          "maximum": 100
        },
        "mostRaise": {
          "type": "number",
          "minimum": 1,
          "maximum": 10
        },
        "slotDepth": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 100
        },
        "sideWidth": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 1
        },
        "sideDepth": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 100
        },
        "pressure": {
          "anyOf": [
            {
              "type": "number",
              "minimum": 0.01,
              "maximum": 100000
            },
            {
              "minItems": 1,
              "maxItems": 100,
              "type": "array",
              "items": {
                "type": "array",
                "prefixItems": [
                  {
                    "type": "number",
                    "minimum": 0.00001,
                    "maximum": 100
                  },
                  {
                    "type": "number",
                    "minimum": 0.01,
                    "maximum": 100000
                  }
                ],
                "items": false,
                "minItems": 2,
                "maxItems": 2
              }
            }
          ]
        },
        "mostSeconds": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 1000000
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "note": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "sources": {
          "minItems": 1,
          "maxItems": 20,
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "for": {
                "minItems": 1,
                "maxItems": 20,
                "type": "array",
                "items": {
                  "type": "string",
                  "enum": [
                    "cuttingSpeed",
                    "feedPerTooth",
                    "leastFeedPerTooth",
                    "mostRaise",
                    "slotDepth",
                    "sideWidth",
                    "sideDepth",
                    "pressure",
                    "mostSeconds",
                    "coolant"
                  ]
                }
              },
              "name": {
                "type": "string",
                "minLength": 1,
                "maxLength": 500
              },
              "url": {
                "type": "string",
                "minLength": 1,
                "maxLength": 500
              }
            },
            "required": [
              "name"
            ],
            "additionalProperties": false
          }
        }
      },
      "required": [
        "material",
        "cuttingSpeed"
      ],
      "additionalProperties": false
    },
    "MachiningOperation": {
      "oneOf": [
        {
          "$ref": "#/$defs/MachiningRough"
        },
        {
          "$ref": "#/$defs/MachiningRest"
        },
        {
          "$ref": "#/$defs/MachiningRaster"
        },
        {
          "$ref": "#/$defs/MachiningWaterline"
        },
        {
          "$ref": "#/$defs/MachiningSpiral"
        },
        {
          "$ref": "#/$defs/MachiningFollow"
        },
        {
          "$ref": "#/$defs/MachiningDrill"
        },
        {
          "$ref": "#/$defs/MachiningChamfer"
        },
        {
          "$ref": "#/$defs/MachiningEngrave"
        },
        {
          "$ref": "#/$defs/MachiningCarve"
        },
        {
          "$ref": "#/$defs/MachiningThread"
        },
        {
          "$ref": "#/$defs/MachiningTap"
        },
        {
          "$ref": "#/$defs/MachiningPause"
        },
        {
          "$ref": "#/$defs/MachiningOwnLines"
        },
        {
          "$ref": "#/$defs/MachiningTakeAway"
        }
      ],
      "type": "object",
      "discriminator": {
        "propertyName": "type",
        "mapping": {
          "rough": "#/$defs/MachiningRough",
          "rest": "#/$defs/MachiningRest",
          "raster": "#/$defs/MachiningRaster",
          "waterline": "#/$defs/MachiningWaterline",
          "spiral": "#/$defs/MachiningSpiral",
          "follow": "#/$defs/MachiningFollow",
          "drill": "#/$defs/MachiningDrill",
          "chamfer": "#/$defs/MachiningChamfer",
          "engrave": "#/$defs/MachiningEngrave",
          "carve": "#/$defs/MachiningCarve",
          "thread": "#/$defs/MachiningThread",
          "tap": "#/$defs/MachiningTap",
          "pause": "#/$defs/MachiningPause",
          "ownLines": "#/$defs/MachiningOwnLines",
          "takeAway": "#/$defs/MachiningTakeAway"
        }
      }
    },
    "MachiningOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "maxItems": 2,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "glb",
              "stock"
            ]
          }
        },
        "surfaceVoxels": {
          "type": "number",
          "enum": [
            1,
            2,
            4,
            8
          ]
        },
        "recording": {
          "$ref": "#/$defs/MachiningRecording"
        },
        "stocksAfter": {
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          }
        }
      },
      "additionalProperties": false
    },
    "MachiningOwnLines": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "ownLines"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "lines": {
          "minItems": 1,
          "maxItems": 200,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500,
            "pattern": "^[\\t -$&-~]*$"
          }
        }
      },
      "required": [
        "type",
        "id",
        "lines"
      ],
      "additionalProperties": false
    },
    "MachiningOwnProgram": {
      "type": "object",
      "properties": {
        "dialect": {
          "$ref": "#/$defs/MachiningDialect"
        },
        "unit": {
          "type": "string",
          "enum": [
            "mm",
            "in"
          ]
        },
        "origin": {
          "type": "integer",
          "minimum": 1,
          "maximum": 6
        },
        "rounding": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "setup": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        }
      },
      "required": [
        "dialect"
      ],
      "additionalProperties": false
    },
    "MachiningPart": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        }
      },
      "additionalProperties": false
    },
    "MachiningPause": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "pause"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "seconds": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 86400
        },
        "message": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        }
      },
      "required": [
        "type",
        "id"
      ],
      "additionalProperties": false
    },
    "MachiningPlanBody": {
      "type": "object",
      "properties": {
        "unit": {
          "type": "string",
          "enum": [
            "mm",
            "cm",
            "m",
            "in",
            "ft"
          ]
        },
        "tolerance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "voxel": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "draft": {
          "type": "boolean"
        },
        "part": {
          "$ref": "#/$defs/MachiningPart"
        },
        "stock": {
          "$ref": "#/$defs/MachiningStock"
        },
        "material": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "materials": {
          "maxItems": 200,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningMaterial"
          }
        },
        "cutters": {
          "minItems": 1,
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningCutter"
          }
        },
        "machine": {
          "$ref": "#/$defs/MachiningMachine"
        },
        "frame": {
          "$ref": "#/$defs/MachiningFrame"
        },
        "place": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "fixtures": {
          "maxItems": 32,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningFixture"
          }
        },
        "operations": {
          "minItems": 1,
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningOperation"
          }
        },
        "setups": {
          "minItems": 1,
          "maxItems": 16,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningSetup"
          }
        },
        "changes": {
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningChange"
          }
        },
        "holderReach": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "from": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "advice": {
          "type": "boolean"
        },
        "program": {
          "$ref": "#/$defs/MachiningProgram"
        },
        "outputs": {
          "$ref": "#/$defs/MachiningOutputOptions"
        }
      },
      "required": [
        "unit",
        "part",
        "stock",
        "cutters"
      ],
      "additionalProperties": false
    },
    "MachiningProgram": {
      "type": "object",
      "properties": {
        "dialect": {
          "$ref": "#/$defs/MachiningDialect"
        },
        "unit": {
          "type": "string",
          "enum": [
            "mm",
            "in"
          ]
        },
        "origin": {
          "type": "integer",
          "minimum": 1,
          "maximum": 6
        },
        "rounding": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "title": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "number": {
          "type": "integer",
          "minimum": 1,
          "maximum": 9999
        },
        "evenWithErrors": {
          "type": "boolean"
        }
      },
      "required": [
        "dialect"
      ],
      "additionalProperties": false
    },
    "MachiningRaster": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "raster"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "stepOver": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "ridge": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "direction": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "mostSlope": {
          "type": "number",
          "minimum": 0,
          "maximum": 90
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional",
            "either"
          ]
        }
      },
      "required": [
        "type",
        "id",
        "cutter"
      ],
      "additionalProperties": false
    },
    "MachiningRecording": {
      "type": "object",
      "properties": {
        "frames": {
          "type": "integer",
          "minimum": 1,
          "maximum": 10000
        },
        "triangles": {
          "type": "integer",
          "minimum": 1000,
          "maximum": 1000000
        },
        "deviations": {
          "type": "boolean"
        }
      },
      "additionalProperties": false
    },
    "MachiningRest": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "rest"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "stepOver": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "steady": {
          "type": "boolean"
        },
        "stepUp": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "followLoad": {
          "type": "boolean"
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional",
            "either"
          ]
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        },
        "leastDepth": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        }
      },
      "required": [
        "type",
        "id",
        "cutter"
      ],
      "additionalProperties": false
    },
    "MachiningRough": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "rough"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "stepOver": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "steady": {
          "type": "boolean"
        },
        "stepUp": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "followLoad": {
          "type": "boolean"
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional",
            "either"
          ]
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        },
        "leastDepth": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        }
      },
      "required": [
        "type",
        "id",
        "cutter"
      ],
      "additionalProperties": false
    },
    "MachiningSetup": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "frame": {
          "$ref": "#/$defs/MachiningFrame"
        },
        "place": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "fixtures": {
          "maxItems": 32,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningFixture"
          }
        },
        "operations": {
          "minItems": 1,
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningOperation"
          }
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    },
    "MachiningSimulateBody": {
      "type": "object",
      "properties": {
        "unit": {
          "type": "string",
          "enum": [
            "mm",
            "cm",
            "m",
            "in",
            "ft"
          ]
        },
        "tolerance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "voxel": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "draft": {
          "type": "boolean"
        },
        "part": {
          "$ref": "#/$defs/MachiningPart"
        },
        "stock": {
          "$ref": "#/$defs/MachiningStock"
        },
        "material": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "materials": {
          "maxItems": 200,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningMaterial"
          }
        },
        "cutters": {
          "minItems": 1,
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningCutter"
          }
        },
        "machine": {
          "$ref": "#/$defs/MachiningMachine"
        },
        "frame": {
          "$ref": "#/$defs/MachiningFrame"
        },
        "place": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            },
            {
              "type": "number",
              "minimum": -10000,
              "maximum": 10000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "fixtures": {
          "maxItems": 32,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningFixture"
          }
        },
        "operations": {
          "minItems": 1,
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningOperation"
          }
        },
        "setups": {
          "minItems": 1,
          "maxItems": 16,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningSetup"
          }
        },
        "changes": {
          "maxItems": 1000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningChange"
          }
        },
        "holderReach": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "programFileId": {
          "type": "string",
          "minLength": 1
        },
        "program": {
          "$ref": "#/$defs/MachiningOwnProgram"
        },
        "compareWithStockFileId": {
          "type": "string",
          "minLength": 1
        },
        "outputs": {
          "$ref": "#/$defs/MachiningSimulationOutputOptions"
        }
      },
      "required": [
        "unit",
        "part",
        "stock",
        "cutters",
        "programFileId",
        "program"
      ],
      "additionalProperties": false
    },
    "MachiningSimulationOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "maxItems": 2,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "glb",
              "stock"
            ]
          }
        },
        "surfaceVoxels": {
          "type": "number",
          "enum": [
            1,
            2,
            4,
            8
          ]
        },
        "recording": {
          "$ref": "#/$defs/MachiningRecording"
        }
      },
      "additionalProperties": false
    },
    "MachiningSpiral": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "spiral"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "ridge": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional"
          ]
        }
      },
      "required": [
        "type",
        "id",
        "cutter"
      ],
      "additionalProperties": false
    },
    "MachiningStock": {
      "oneOf": [
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "box"
            },
            "margin": {
              "type": "number",
              "minimum": 0,
              "maximum": 10000
            },
            "least": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 3,
              "maxItems": 3
            },
            "most": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 3,
              "maxItems": 3
            }
          },
          "required": [
            "type"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "cylinder"
            },
            "origin": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 3,
              "maxItems": 3
            },
            "axis": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 3,
              "maxItems": 3
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "height": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "origin",
            "axis",
            "diameter",
            "height"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "file"
            },
            "stepFileId": {
              "type": "string",
              "minLength": 1
            },
            "meshFileId": {
              "type": "string",
              "minLength": 1
            },
            "fileUnit": {
              "$ref": "#/$defs/LengthUnit"
            },
            "solid": {
              "type": "integer",
              "minimum": 0,
              "maximum": 100000
            }
          },
          "required": [
            "type"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "around"
            },
            "allowance": {
              "type": "number",
              "minimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "allowance"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "saved"
            },
            "stockFileId": {
              "type": "string",
              "minLength": 1
            }
          },
          "required": [
            "type",
            "stockFileId"
          ],
          "additionalProperties": false
        }
      ],
      "type": "object"
    },
    "MachiningTakeAway": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "takeAway"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "places": {
          "minItems": 1,
          "maxItems": 1000,
          "type": "array",
          "items": {
            "type": "array",
            "prefixItems": [
              {
                "type": "number",
                "minimum": -10000,
                "maximum": 10000
              },
              {
                "type": "number",
                "minimum": -10000,
                "maximum": 10000
              },
              {
                "type": "number",
                "minimum": -10000,
                "maximum": 10000
              }
            ],
            "items": false,
            "minItems": 3,
            "maxItems": 3
          }
        }
      },
      "required": [
        "type",
        "id"
      ],
      "additionalProperties": false
    },
    "MachiningTap": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "tap"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "holes": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningHole"
          }
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "holes"
      ],
      "additionalProperties": false
    },
    "MachiningThread": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "thread"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "holes": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "$ref": "#/$defs/MachiningHole"
          }
        },
        "diameter": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "pitch": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "threadDepth": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "passes": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50
        },
        "hand": {
          "type": "string",
          "enum": [
            "right",
            "left"
          ]
        },
        "outside": {
          "type": "boolean"
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional",
            "either"
          ]
        }
      },
      "required": [
        "type",
        "id",
        "cutter",
        "holes",
        "diameter"
      ],
      "additionalProperties": false
    },
    "MachiningTip": {
      "oneOf": [
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "flat"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "ball"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "bullNose"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "cornerRadius": {
              "type": "number",
              "minimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter",
            "cornerRadius"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "taper"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "tipDiameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "angle": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 179
            },
            "cornerRadius": {
              "type": "number",
              "minimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter",
            "tipDiameter",
            "angle"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "vBit"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "angle": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 179
            },
            "tipDiameter": {
              "type": "number",
              "minimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter",
            "angle"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "drill"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "tipAngle": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 179
            }
          },
          "required": [
            "type",
            "diameter",
            "tipAngle"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "lollipop"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "neckDiameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter",
            "neckDiameter"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "saw"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "thickness": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "collar": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            }
          },
          "required": [
            "type",
            "diameter",
            "thickness"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "profile"
            },
            "start": {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                },
                {
                  "type": "number",
                  "minimum": -10000,
                  "maximum": 10000
                }
              ],
              "items": false,
              "minItems": 2,
              "maxItems": 2
            },
            "sides": {
              "minItems": 1,
              "maxItems": 256,
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "to": {
                    "type": "array",
                    "prefixItems": [
                      {
                        "type": "number",
                        "minimum": -10000,
                        "maximum": 10000
                      },
                      {
                        "type": "number",
                        "minimum": -10000,
                        "maximum": 10000
                      }
                    ],
                    "items": false,
                    "minItems": 2,
                    "maxItems": 2
                  },
                  "radius": {
                    "type": "number",
                    "minimum": -10000,
                    "maximum": 10000
                  }
                },
                "required": [
                  "to"
                ],
                "additionalProperties": false
              }
            }
          },
          "required": [
            "type",
            "sides"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "threadMill"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "neckDiameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "pitch": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "rows": {
              "type": "integer",
              "minimum": 1,
              "maximum": 50
            },
            "angle": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 179
            }
          },
          "required": [
            "type",
            "diameter",
            "neckDiameter",
            "pitch"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "type": {
              "type": "string",
              "const": "tap"
            },
            "diameter": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "pitch": {
              "type": "number",
              "exclusiveMinimum": 0,
              "maximum": 10000
            },
            "leadThreads": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 50
            }
          },
          "required": [
            "type",
            "diameter",
            "pitch"
          ],
          "additionalProperties": false
        }
      ],
      "type": "object"
    },
    "MachiningWaterline": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "waterline"
        },
        "id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "cutter": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        },
        "entryFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "linkFeed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "spindleSpeed": {
          "type": "number",
          "minimum": 1,
          "maximum": 1000000
        },
        "turns": {
          "type": "string",
          "enum": [
            "clockwise",
            "counterClockwise"
          ]
        },
        "coolant": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "flood",
              "mist",
              "throughTool",
              "air",
              "extraction"
            ]
          }
        },
        "allowance": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "holderRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "fixtureRoom": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "clearance": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 10000
        },
        "gridStep": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "rest": {
          "type": "object",
          "properties": {
            "every": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            },
            "seconds": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 86400
            }
          },
          "required": [
            "every",
            "seconds"
          ],
          "additionalProperties": false
        },
        "feed": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000
        },
        "stepDown": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "ridge": {
          "type": "number",
          "minimum": 0,
          "maximum": 10000
        },
        "leastSlope": {
          "type": "number",
          "minimum": 0,
          "maximum": 90
        },
        "top": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "bottom": {
          "type": "number",
          "minimum": -10000,
          "maximum": 10000
        },
        "way": {
          "type": "string",
          "enum": [
            "climb",
            "conventional"
          ]
        },
        "entryAngle": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 90
        }
      },
      "required": [
        "type",
        "id",
        "cutter"
      ],
      "additionalProperties": false
    },
    "MapStep": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "map"
        },
        "items": {},
        "steps": {
          "minItems": 1,
          "type": "array",
          "items": {
            "$ref": "#/$defs/NestedStep"
          }
        },
        "reduce": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/NestedStep"
          }
        },
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "items",
        "steps"
      ],
      "additionalProperties": false
    },
    "MeshAngle": {
      "type": "number",
      "minimum": 0.01,
      "maximum": 3.141592653589793
    },
    "MeshPrecision": {
      "type": "number",
      "minimum": 0.0001,
      "maximum": 10,
      "example": 0.1
    },
    "ModelSubmissionBody": {
      "type": "object",
      "properties": {
        "params": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {}
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "outputs"
      ],
      "additionalProperties": false
    },
    "NestedChoiceStep": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "choice"
        },
        "value": {},
        "operator": {
          "type": "string",
          "enum": [
            "eq",
            "neq",
            "gt",
            "gte",
            "lt",
            "lte",
            "exists"
          ]
        },
        "compareTo": {},
        "then": {
          "minItems": 1,
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnermostStep"
          }
        },
        "else": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnermostStep"
          }
        },
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "value",
        "operator",
        "then"
      ],
      "additionalProperties": false
    },
    "NestedMapStep": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "const": "map"
        },
        "items": {},
        "steps": {
          "minItems": 1,
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnermostStep"
          }
        },
        "reduce": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/InnermostStep"
          }
        },
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "type",
        "items",
        "steps"
      ],
      "additionalProperties": false
    },
    "NestedStep": {
      "anyOf": [
        {
          "$ref": "#/$defs/NestedMapStep"
        },
        {
          "$ref": "#/$defs/NestedChoiceStep"
        },
        {
          "$ref": "#/$defs/InnerPipelineStep"
        }
      ]
    },
    "NestingInspectBody": {
      "type": "object",
      "properties": {
        "stepFileIds": {
          "minItems": 1,
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "options": {
          "$ref": "#/$defs/NestingInspectOptions"
        }
      },
      "required": [
        "stepFileIds"
      ],
      "additionalProperties": false
    },
    "NestingInspectOptions": {
      "type": "object",
      "properties": {
        "sheets": {
          "maxItems": 100,
          "type": "array",
          "items": {
            "anyOf": [
              {
                "$ref": "#/$defs/NestingStrip"
              },
              {
                "$ref": "#/$defs/NestingSheet"
              }
            ]
          }
        },
        "parts": {
          "maxItems": 5000,
          "type": "array",
          "items": {
            "anyOf": [
              {
                "$ref": "#/$defs/NestingPartOptions"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "spacing": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "margin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "timeBudgetSeconds": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 120
        },
        "tolerance": {
          "type": "number",
          "minimum": 1e-9,
          "maximum": 1000000000
        },
        "evaluationBudget": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000000000000
        },
        "seed": {
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "sheetGap": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        }
      },
      "additionalProperties": false
    },
    "NestingNestBody": {
      "type": "object",
      "properties": {
        "stepFileIds": {
          "minItems": 1,
          "maxItems": 50,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "options": {
          "$ref": "#/$defs/NestingOptions"
        },
        "outputs": {
          "$ref": "#/$defs/NestingOutputOptions"
        }
      },
      "required": [
        "stepFileIds",
        "options"
      ],
      "additionalProperties": false
    },
    "NestingOptions": {
      "type": "object",
      "properties": {
        "sheets": {
          "minItems": 1,
          "maxItems": 100,
          "type": "array",
          "items": {
            "anyOf": [
              {
                "$ref": "#/$defs/NestingStrip"
              },
              {
                "$ref": "#/$defs/NestingSheet"
              }
            ]
          }
        },
        "parts": {
          "maxItems": 5000,
          "type": "array",
          "items": {
            "anyOf": [
              {
                "$ref": "#/$defs/NestingPartOptions"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "spacing": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "margin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "timeBudgetSeconds": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 120
        },
        "tolerance": {
          "type": "number",
          "minimum": 1e-9,
          "maximum": 1000000000
        },
        "evaluationBudget": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000000000000
        },
        "seed": {
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "sheetGap": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        }
      },
      "required": [
        "sheets"
      ],
      "additionalProperties": false
    },
    "NestingOutputFormat": {
      "type": "string",
      "enum": [
        "step",
        "stpz",
        "decomposed-mesh",
        "gltf",
        "dxf",
        "svg",
        "outlines"
      ]
    },
    "NestingOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 10,
          "type": "array",
          "items": {
            "$ref": "#/$defs/NestingOutputFormat"
          }
        },
        "meshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "gltfMeshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "draco": {
          "$ref": "#/$defs/DracoCompressionOptions"
        },
        "adjustYtoZ": {
          "type": "boolean"
        },
        "unit": {
          "$ref": "#/$defs/LengthUnit"
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "NestingPartOptions": {
      "type": "object",
      "properties": {
        "quantity": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "rotations": {
          "$ref": "#/$defs/NestingRotations"
        },
        "allowFlip": {
          "type": "boolean"
        },
        "priority": {
          "type": "integer",
          "minimum": -1000000,
          "maximum": 1000000
        },
        "xDirection": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number"
            },
            {
              "type": "number"
            },
            {
              "type": "number"
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "additionalProperties": false
    },
    "NestingRotations": {
      "oneOf": [
        {
          "type": "object",
          "properties": {
            "mode": {
              "type": "string",
              "const": "fixed"
            },
            "angles": {
              "minItems": 1,
              "maxItems": 720,
              "type": "array",
              "items": {
                "type": "number",
                "minimum": -36000,
                "maximum": 36000
              }
            }
          },
          "required": [
            "mode",
            "angles"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "mode": {
              "type": "string",
              "const": "step"
            },
            "step": {
              "type": "number",
              "minimum": 0.5,
              "maximum": 360
            }
          },
          "required": [
            "mode",
            "step"
          ],
          "additionalProperties": false
        },
        {
          "type": "object",
          "properties": {
            "mode": {
              "type": "string",
              "const": "free"
            }
          },
          "required": [
            "mode"
          ],
          "additionalProperties": false
        }
      ],
      "type": "object"
    },
    "NestingSheet": {
      "type": "object",
      "properties": {
        "width": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000000
        },
        "height": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000000
        },
        "quantity": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "cost": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000000
        },
        "strip": {
          "type": "boolean",
          "const": false
        }
      },
      "required": [
        "width",
        "height"
      ],
      "additionalProperties": false
    },
    "NestingStrip": {
      "type": "object",
      "properties": {
        "strip": {
          "type": "boolean",
          "const": true
        },
        "height": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 1000000000
        },
        "cost": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000000
        }
      },
      "required": [
        "strip",
        "height"
      ],
      "additionalProperties": false
    },
    "OutputFormat": {
      "type": "string",
      "enum": [
        "step",
        "stpz",
        "decomposed-mesh",
        "gltf"
      ]
    },
    "OutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 10,
          "type": "array",
          "items": {
            "$ref": "#/$defs/OutputFormat"
          }
        },
        "meshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "gltfMeshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "draco": {
          "$ref": "#/$defs/DracoCompressionOptions"
        },
        "adjustYtoZ": {
          "type": "boolean"
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "PartFacesBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "faceAngle": {
          "type": "number",
          "minimum": 1,
          "maximum": 90
        }
      },
      "additionalProperties": false
    },
    "PartLoad": {
      "type": "object",
      "properties": {
        "faces": {
          "minItems": 1,
          "maxItems": 2000,
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 1000000
          }
        },
        "force": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000000,
              "maximum": 1000000000000
            },
            {
              "type": "number",
              "minimum": -1000000000000,
              "maximum": 1000000000000
            },
            {
              "type": "number",
              "minimum": -1000000000000,
              "maximum": 1000000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "pressure": {
          "type": "number",
          "minimum": -1000000000000,
          "maximum": 1000000000000
        },
        "torque": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "required": [
        "faces"
      ],
      "additionalProperties": false
    },
    "PartLoadCase": {
      "type": "object",
      "properties": {
        "loads": {
          "minItems": 1,
          "maxItems": 64,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PartLoad"
          }
        },
        "gravity": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -100000,
              "maximum": 100000
            },
            {
              "type": "number",
              "minimum": -100000,
              "maximum": 100000
            },
            {
              "type": "number",
              "minimum": -100000,
              "maximum": 100000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "additionalProperties": false
    },
    "PhoneNestBody": {
      "type": "object",
      "properties": {
        "params": {
          "$ref": "#/$defs/PhoneNestParams"
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "outputs"
      ],
      "additionalProperties": false
    },
    "PhoneNestParams": {
      "type": "object",
      "properties": {
        "heightBottom": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "heightTop": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "widthBack": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "widthFront": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "length": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 50
        },
        "backOffset": {
          "type": "number",
          "minimum": 0,
          "maximum": 30
        },
        "thickness": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 5
        },
        "applyOrnaments": {
          "type": "boolean"
        },
        "filletRadius": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 15
        },
        "phoneHeight": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 35
        },
        "phoneWidth": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 35
        },
        "phoneThickness": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 3
        },
        "precision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "rotation": {
          "type": "number",
          "minimum": -360,
          "maximum": 360
        },
        "scale": {
          "$ref": "#/$defs/PositiveScale"
        },
        "origin": {
          "$ref": "#/$defs/Point3"
        },
        "direction": {
          "$ref": "#/$defs/Direction3"
        }
      },
      "additionalProperties": false
    },
    "PipelineAnyStep": {
      "anyOf": [
        {
          "$ref": "#/$defs/MapStep"
        },
        {
          "$ref": "#/$defs/ChoiceStep"
        },
        {
          "$ref": "#/$defs/PipelineStep"
        }
      ]
    },
    "PipelineBody": {
      "type": "object",
      "properties": {
        "steps": {
          "minItems": 1,
          "maxItems": 50,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PipelineAnyStep"
          }
        },
        "inputFiles": {
          "maxItems": 5,
          "type": "array",
          "items": {
            "$ref": "#/$defs/InputFileItem"
          }
        },
        "outputs": {
          "$ref": "#/$defs/PipelineOutputOptions"
        }
      },
      "required": [
        "steps"
      ],
      "additionalProperties": false
    },
    "PipelineOutputFormat": {
      "type": "string",
      "enum": [
        "step",
        "stpz",
        "decomposed-mesh",
        "gltf",
        "json",
        "csv",
        "stl",
        "3mf",
        "brep",
        "brep-binary"
      ]
    },
    "PipelineOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 10,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PipelineOutputFormat"
          }
        },
        "meshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "gltfMeshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "draco": {
          "$ref": "#/$defs/DracoCompressionOptions"
        },
        "adjustYtoZ": {
          "type": "boolean"
        },
        "includePipelineInMetadata": {
          "type": "boolean"
        },
        "unit": {
          "$ref": "#/$defs/LengthUnit"
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "PipelineStep": {
      "type": "object",
      "properties": {
        "operation": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200
        },
        "params": {},
        "output": {
          "type": "boolean"
        }
      },
      "required": [
        "operation",
        "params"
      ],
      "additionalProperties": false
    },
    "PlateauFoamBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "seeds": {
          "$ref": "#/$defs/PlateauFoamSeeds"
        },
        "points": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "array",
            "prefixItems": [
              {
                "type": "number",
                "minimum": -1000000000,
                "maximum": 1000000000
              },
              {
                "type": "number",
                "minimum": -1000000000,
                "maximum": 1000000000
              },
              {
                "type": "number",
                "minimum": -1000000000,
                "maximum": 1000000000
              }
            ],
            "items": false,
            "minItems": 3,
            "maxItems": 3
          }
        },
        "weights": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "number"
          }
        },
        "sizes": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "number",
            "minimum": 1e-7,
            "maximum": 1000000000
          }
        },
        "radius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "grading": {
          "$ref": "#/$defs/PlateauFoamGrading"
        },
        "voxel": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "blend": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "skin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "bow": {
          "type": "number",
          "minimum": 0,
          "maximum": 0.25
        },
        "relaxRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000
        },
        "relaxStrength": {
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "relaxDamping": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 1
        },
        "surfaceStruts": {
          "type": "string",
          "enum": [
            "none",
            "cellEdges",
            "cellAndPartEdges"
          ]
        },
        "edges": {
          "type": "string",
          "enum": [
            "sharp",
            "rounded"
          ]
        },
        "edgeRadius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "smoothRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 20
        },
        "escapeHoles": {
          "minItems": 1,
          "maxItems": 64,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PlateauFoamEscapeHole"
          }
        },
        "outsideSeeds": {
          "type": "string",
          "enum": [
            "refuse",
            "drop"
          ]
        },
        "coincidentSeeds": {
          "type": "string",
          "enum": [
            "refuse",
            "merge"
          ]
        },
        "simplifyTolerance": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "outputs": {
          "$ref": "#/$defs/PlateauFoamOutputOptions"
        }
      },
      "additionalProperties": false
    },
    "PlateauFoamEscapeHole": {
      "type": "object",
      "properties": {
        "point": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "radius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "direction": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        }
      },
      "required": [
        "point",
        "radius"
      ],
      "additionalProperties": false
    },
    "PlateauFoamGrading": {
      "type": "object",
      "properties": {
        "depth": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "skinRadius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "falloff": {
          "type": "string",
          "enum": [
            "linear",
            "smooth",
            "inverse",
            "exponential"
          ]
        }
      },
      "required": [
        "depth"
      ],
      "additionalProperties": false
    },
    "PlateauFoamOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 2,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "stl",
              "3mf"
            ]
          }
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "PlateauFoamPreviewBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "seeds": {
          "$ref": "#/$defs/PlateauFoamSeeds"
        },
        "points": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "array",
            "prefixItems": [
              {
                "type": "number",
                "minimum": -1000000000,
                "maximum": 1000000000
              },
              {
                "type": "number",
                "minimum": -1000000000,
                "maximum": 1000000000
              },
              {
                "type": "number",
                "minimum": -1000000000,
                "maximum": 1000000000
              }
            ],
            "items": false,
            "minItems": 3,
            "maxItems": 3
          }
        },
        "weights": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "number"
          }
        },
        "sizes": {
          "minItems": 1,
          "maxItems": 10000,
          "type": "array",
          "items": {
            "type": "number",
            "minimum": 1e-7,
            "maximum": 1000000000
          }
        },
        "radius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "grading": {
          "$ref": "#/$defs/PlateauFoamGrading"
        },
        "voxel": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "blend": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "skin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "bow": {
          "type": "number",
          "minimum": 0,
          "maximum": 0.25
        },
        "relaxRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000
        },
        "relaxStrength": {
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "relaxDamping": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 1
        },
        "surfaceStruts": {
          "type": "string",
          "enum": [
            "none",
            "cellEdges",
            "cellAndPartEdges"
          ]
        },
        "edges": {
          "type": "string",
          "enum": [
            "sharp",
            "rounded"
          ]
        },
        "edgeRadius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "smoothRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 20
        },
        "escapeHoles": {
          "minItems": 1,
          "maxItems": 64,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PlateauFoamEscapeHole"
          }
        },
        "outsideSeeds": {
          "type": "string",
          "enum": [
            "refuse",
            "drop"
          ]
        },
        "coincidentSeeds": {
          "type": "string",
          "enum": [
            "refuse",
            "merge"
          ]
        },
        "simplifyTolerance": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "outputs": {
          "$ref": "#/$defs/PlateauFoamOutputOptions"
        }
      },
      "additionalProperties": false
    },
    "PlateauFoamSeeds": {
      "type": "object",
      "properties": {
        "method": {
          "type": "string",
          "enum": [
            "poisson",
            "random",
            "grid"
          ]
        },
        "maxSpacing": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "minSpacing": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "count": {
          "type": "integer",
          "minimum": 1,
          "maximum": 10000
        },
        "spacing": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "jitter": {
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "seed": {
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "relax": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100
        }
      },
      "additionalProperties": false
    },
    "Point3": {
      "type": "array",
      "prefixItems": [
        {
          "type": "number",
          "minimum": -1000,
          "maximum": 1000
        },
        {
          "type": "number",
          "minimum": -1000,
          "maximum": 1000
        },
        {
          "type": "number",
          "minimum": -1000,
          "maximum": 1000
        }
      ],
      "items": false,
      "minItems": 3,
      "maxItems": 3
    },
    "PositiveScale": {
      "type": "number",
      "minimum": 0.000001,
      "maximum": 1000
    },
    "ReactionLatticeBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "pattern": {
          "type": "string",
          "enum": [
            "maze",
            "coral",
            "custom"
          ]
        },
        "feed": {
          "type": "number",
          "minimum": 0.029,
          "maximum": 0.0545
        },
        "kill": {
          "type": "number",
          "minimum": 0.057,
          "maximum": 0.062
        },
        "spacing": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "steps": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50000
        },
        "seed": {
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "form": {
          "type": "string",
          "enum": [
            "sheet",
            "network"
          ]
        },
        "thickness": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "offset": {
          "type": "number",
          "minimum": -1000000000,
          "maximum": 1000000000
        },
        "voxel": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "skin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "blend": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "edges": {
          "type": "string",
          "enum": [
            "sharp",
            "rounded"
          ]
        },
        "edgeRadius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "smoothRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 20
        },
        "simplifyTolerance": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "outputs": {
          "$ref": "#/$defs/ReactionLatticeOutputOptions"
        }
      },
      "required": [
        "spacing"
      ],
      "additionalProperties": false
    },
    "ReactionLatticeOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 2,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "stl",
              "3mf"
            ]
          }
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "StepToGltfAdvancedBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "options": {
          "$ref": "#/$defs/ConvertAdvancedOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "StepToGltfAdvancedWithDracoBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "options": {
          "$ref": "#/$defs/ConvertAdvancedOptions"
        },
        "draco": {
          "$ref": "#/$defs/DracoCompressionOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "StepToGltfBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "meshAngle": {
          "$ref": "#/$defs/MeshAngle"
        },
        "meshRelative": {
          "type": "boolean"
        },
        "internalVerticesMode": {
          "type": "boolean"
        },
        "controlSurfaceDeflection": {
          "type": "boolean"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "StepToGltfWithDracoBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "meshAngle": {
          "$ref": "#/$defs/MeshAngle"
        },
        "meshRelative": {
          "type": "boolean"
        },
        "internalVerticesMode": {
          "type": "boolean"
        },
        "controlSurfaceDeflection": {
          "type": "boolean"
        },
        "draco": {
          "$ref": "#/$defs/DracoCompressionOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "StockCompareBody": {
      "type": "object",
      "properties": {
        "unit": {
          "type": "string",
          "enum": [
            "mm",
            "cm",
            "m",
            "in",
            "ft"
          ]
        },
        "firstStockFileId": {
          "type": "string",
          "minLength": 1
        },
        "secondStockFileId": {
          "type": "string",
          "minLength": 1
        }
      },
      "required": [
        "unit",
        "firstStockFileId",
        "secondStockFileId"
      ],
      "additionalProperties": false
    },
    "StressBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "faceAngle": {
          "type": "number",
          "minimum": 1,
          "maximum": 90
        },
        "held": {
          "minItems": 1,
          "maxItems": 2000,
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 1000000
          }
        },
        "poisson": {
          "type": "number",
          "minimum": 0,
          "maximum": 0.45
        },
        "density": {
          "type": "number",
          "minimum": 1,
          "maximum": 100000
        },
        "cases": {
          "minItems": 1,
          "maxItems": 16,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PartLoadCase"
          }
        },
        "youngModulus": {
          "type": "number",
          "minimum": 0.000001,
          "maximum": 1000000000000000
        },
        "cellSize": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "surfaceSize": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        }
      },
      "required": [
        "held",
        "cases",
        "youngModulus"
      ],
      "additionalProperties": false
    },
    "TopologyBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "faceAngle": {
          "type": "number",
          "minimum": 1,
          "maximum": 90
        },
        "held": {
          "minItems": 1,
          "maxItems": 2000,
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 1000000
          }
        },
        "poisson": {
          "type": "number",
          "minimum": 0,
          "maximum": 0.45
        },
        "density": {
          "type": "number",
          "minimum": 1,
          "maximum": 100000
        },
        "cases": {
          "minItems": 1,
          "maxItems": 16,
          "type": "array",
          "items": {
            "$ref": "#/$defs/PartLoadCase"
          }
        },
        "massShare": {
          "type": "number",
          "minimum": 0.01,
          "maximum": 0.95
        },
        "leastMember": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "youngModulus": {
          "type": "number",
          "minimum": 0.000001,
          "maximum": 1000000000000000
        },
        "cellSize": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "smoothRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 20
        },
        "simplifyTolerance": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "outputs": {
          "$ref": "#/$defs/TopologyOutputOptions"
        }
      },
      "required": [
        "held",
        "cases",
        "massShare",
        "leastMember"
      ],
      "additionalProperties": false
    },
    "TopologyOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 2,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "stl",
              "3mf"
            ]
          }
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "TpmsBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "kind": {
          "type": "string",
          "enum": [
            "gyroid",
            "schwarzP",
            "diamond",
            "neovius",
            "iwp"
          ]
        },
        "form": {
          "type": "string",
          "enum": [
            "sheet",
            "network"
          ]
        },
        "cellSize": {
          "anyOf": [
            {
              "type": "number",
              "minimum": 1e-7,
              "maximum": 1000000000
            },
            {
              "type": "array",
              "prefixItems": [
                {
                  "type": "number",
                  "minimum": 1e-7,
                  "maximum": 1000000000
                },
                {
                  "type": "number",
                  "minimum": 1e-7,
                  "maximum": 1000000000
                },
                {
                  "type": "number",
                  "minimum": 1e-7,
                  "maximum": 1000000000
                }
              ],
              "items": false,
              "minItems": 3,
              "maxItems": 3
            }
          ]
        },
        "thickness": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "offset": {
          "type": "number",
          "minimum": -1000000000,
          "maximum": 1000000000
        },
        "origin": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            },
            {
              "type": "number",
              "minimum": -1000000000,
              "maximum": 1000000000
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "rotation": {
          "type": "array",
          "prefixItems": [
            {
              "type": "number",
              "minimum": -360,
              "maximum": 360
            },
            {
              "type": "number",
              "minimum": -360,
              "maximum": 360
            },
            {
              "type": "number",
              "minimum": -360,
              "maximum": 360
            }
          ],
          "items": false,
          "minItems": 3,
          "maxItems": 3
        },
        "voxel": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "skin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "blend": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "edges": {
          "type": "string",
          "enum": [
            "sharp",
            "rounded"
          ]
        },
        "edgeRadius": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "smoothRounds": {
          "type": "integer",
          "minimum": 0,
          "maximum": 20
        },
        "simplifyTolerance": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "outputs": {
          "$ref": "#/$defs/TpmsOutputOptions"
        }
      },
      "required": [
        "cellSize"
      ],
      "additionalProperties": false
    },
    "TpmsOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 2,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "stl",
              "3mf"
            ]
          }
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "UnfoldAndNestBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "kFactor": {
          "default": 0.5,
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "thicknessOverride": {
          "default": 0,
          "type": "number",
          "minimum": 0
        },
        "nesting": {
          "$ref": "#/$defs/UnfoldNestingOptions"
        },
        "outputs": {
          "$ref": "#/$defs/UnfoldAndNestOutputOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "UnfoldAndNestOutputOptions": {
      "type": "object",
      "properties": {
        "formats": {
          "minItems": 1,
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "step",
              "stpz",
              "decomposed-mesh",
              "gltf",
              "dxf",
              "svg",
              "outlines",
              "flat-meshes"
            ]
          }
        },
        "meshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "gltfMeshPrecision": {
          "$ref": "#/$defs/MeshPrecision"
        },
        "draco": {
          "$ref": "#/$defs/DracoCompressionOptions"
        },
        "adjustYtoZ": {
          "type": "boolean"
        },
        "unit": {
          "$ref": "#/$defs/LengthUnit"
        }
      },
      "required": [
        "formats"
      ],
      "additionalProperties": false
    },
    "UnfoldFaceReportBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "faceIndex": {
          "default": 0,
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "UnfoldFaceToFlatBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "faceIndex": {
          "default": 0,
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "UnfoldNestingOptions": {
      "type": "object",
      "properties": {
        "sheets": {
          "minItems": 1,
          "maxItems": 100,
          "type": "array",
          "items": {
            "anyOf": [
              {
                "$ref": "#/$defs/NestingStrip"
              },
              {
                "$ref": "#/$defs/NestingSheet"
              }
            ]
          }
        },
        "quantity": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100000
        },
        "rotations": {
          "$ref": "#/$defs/NestingRotations"
        },
        "allowFlip": {
          "type": "boolean"
        },
        "spacing": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "margin": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        },
        "timeBudgetSeconds": {
          "type": "number",
          "minimum": 0.001,
          "maximum": 120
        },
        "tolerance": {
          "type": "number",
          "minimum": 1e-9,
          "maximum": 1000000000
        },
        "evaluationBudget": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1000000000000
        },
        "seed": {
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "sheetGap": {
          "type": "number",
          "minimum": 0,
          "maximum": 1000000000
        }
      },
      "additionalProperties": false
    },
    "UnfoldSolidBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "kFactor": {
          "default": 0.5,
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "thicknessOverride": {
          "default": 0,
          "type": "number",
          "minimum": 0
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "UnfoldSolidReportBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "kFactor": {
          "default": 0.5,
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "thicknessOverride": {
          "default": 0,
          "type": "number",
          "minimum": 0
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "UnfoldSolidToFlatBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "kFactor": {
          "default": 0.5,
          "type": "number",
          "minimum": 0,
          "maximum": 1
        },
        "thicknessOverride": {
          "default": 0,
          "type": "number",
          "minimum": 0
        },
        "outputs": {
          "$ref": "#/$defs/OutputOptions"
        }
      },
      "required": [
        "stepFileId"
      ],
      "additionalProperties": false
    },
    "VibrationBody": {
      "type": "object",
      "properties": {
        "stepFileId": {
          "type": "string",
          "minLength": 1
        },
        "meshFileId": {
          "type": "string",
          "minLength": 1
        },
        "fileUnit": {
          "$ref": "#/$defs/LengthUnit"
        },
        "solid": {
          "type": "integer",
          "minimum": 0,
          "maximum": 100000
        },
        "faceAngle": {
          "type": "number",
          "minimum": 1,
          "maximum": 90
        },
        "held": {
          "minItems": 1,
          "maxItems": 2000,
          "type": "array",
          "items": {
            "type": "integer",
            "minimum": 0,
            "maximum": 1000000
          }
        },
        "poisson": {
          "type": "number",
          "minimum": 0,
          "maximum": 0.45
        },
        "density": {
          "type": "number",
          "minimum": 1,
          "maximum": 100000
        },
        "youngModulus": {
          "type": "number",
          "minimum": 0.000001,
          "maximum": 1000000000000000
        },
        "modeCount": {
          "type": "integer",
          "minimum": 1,
          "maximum": 20
        },
        "cellSize": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        },
        "surfaceSize": {
          "type": "number",
          "minimum": 1e-7,
          "maximum": 1000000000
        }
      },
      "required": [
        "density",
        "youngModulus"
      ],
      "additionalProperties": false
    }
  },
  "endpoints": {
    "cad.execute": "ExecuteBody",
    "cad.pipeline": "PipelineBody",
    "cad.compound": "CompoundExecuteBody",
    "models.submit": "ModelSubmissionBody",
    "models.batchSubmit": "BatchModelSubmissionBody",
    "models.definitions": "DefinitionsBody",
    "convert.stepToGltf": "StepToGltfBody",
    "convert.stepToGltfAdvanced": "StepToGltfAdvancedBody",
    "files.upload": "FileUploadBody",
    "models.submit.dragon-cup": "DragonCupBody",
    "models.submit.phone-nest": "PhoneNestBody"
  }
} as const;
